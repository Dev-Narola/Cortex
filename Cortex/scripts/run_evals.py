"""
Measure Cortex's real search and real answers. See Docs/evaluation.md.

    python scripts/run_evals.py retrieval [--strategies keyword,vector,hybrid,hybrid_rerank]
    python scripts/run_evals.py answers   [--limit 20] [--judge-model MODEL]
    python scripts/run_evals.py agreement evals/results/answers_<...>.json

Needs a migrated Postgres. Everything except ``keyword`` also calls the
configured embedding/LLM provider. The run indexes ``Docs/`` into a throwaway
tenant with the production parser, chunker and embedder, asks every question in
``evals/questions.jsonl`` through the production search/chat services, and
deletes the tenant afterwards. There is no offline mode: if a provider is down
the run fails instead of printing a number.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import os
import subprocess
import sys
import uuid
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

from src.conversation.application.services import AnswerQueryService  # noqa: E402
from src.core.config import settings  # noqa: E402
from src.core.database import AsyncSessionLocal, SessionLocal  # noqa: E402
from src.core.dependencies import get_conversation_llm_provider  # noqa: E402
from src.embedding.domain.errors import EmbeddingError  # noqa: E402
from src.embedding.infrastructure.providers import build_embedding_provider  # noqa: E402
from src.evaluation.scoring import (  # noqa: E402
    cited_sources,
    fixes_and_breaks,
    holds_evidence,
    mean,
    parse_verdict,
    score_retrieval,
    wilson,
)
from src.identity.infrastructure.models import TenantModel, UserModel  # noqa: E402
from src.ingestion.application.chunking import chunk_text  # noqa: E402
from src.ingestion.application.embed_chunks import EmbedDocumentChunksService  # noqa: E402
from src.ingestion.domain.entities import Chunk  # noqa: E402
from src.ingestion.infrastructure.chunk_repository import ChunkRepository  # noqa: E402
from src.ingestion.infrastructure.models import DocumentChunkModel, DocumentModel  # noqa: E402
from src.ingestion.infrastructure.parser_registry import parser_registry  # noqa: E402
from src.ingestion.workers.tasks import DEFAULT_CHUNKING_CONFIG  # noqa: E402
from src.retrieval.application.query.hybrid_search import HybridSearchService  # noqa: E402
from src.retrieval.application.query.query_embedding import QueryEmbeddingService  # noqa: E402
from src.retrieval.application.query.rerank_service import RerankerService  # noqa: E402
from src.retrieval.dependencies import get_reranker_service  # noqa: E402
from src.retrieval.infrastructure.query.full_text_search_repository import (  # noqa: E402
    FullTextSearchRepository,
)
from src.retrieval.infrastructure.query.vector_search_repository import (  # noqa: E402
    VectorSearchRepository,
)
from src.retrieval.infrastructure.reranker import IdentityReranker  # noqa: E402

DOCS = BACKEND.parent / "Docs"
QUESTIONS = BACKEND / "evals" / "questions.jsonl"
RESULTS = BACKEND / "evals" / "results"
STRATEGIES = ("keyword", "vector", "hybrid", "hybrid_rerank")

JUDGE_PROMPT = (
    "You grade the answer of a document question-answering system. Judge only what is "
    "written; do not use outside knowledge.\n"
    "- refused: true if the answer says the sources do not contain the information.\n"
    "- correct: true if the answer conveys the REFERENCE answer. If REFERENCE is NONE, "
    "the question cannot be answered and correct is true only when refused is true.\n"
    "- claims: every factual statement in the answer, each with supported = true only if "
    "the SOURCES state it. Leave it empty for a pure refusal.\n"
    'Reply with JSON only: {"refused": false, "correct": true, '
    '"claims": [{"claim": "...", "supported": true}]}'
)


class _StrictQueryEmbedding(QueryEmbeddingService):
    """One API call per question; the strategies share the vector.

    A failed call ends the run: the service would quietly use keyword search only.
    """

    def __init__(self, provider) -> None:
        super().__init__(provider)
        self._seen: dict[str, list[float]] = {}

    async def embed_query(self, query: str) -> list[float]:
        if query not in self._seen:
            try:
                self._seen[query] = await super().embed_query(query)
            except EmbeddingError as exc:
                raise RuntimeError(f"query embedding failed: {exc}") from exc
        return self._seen[query]


class _CountingSearch(HybridSearchService):
    """The production search. It hides a failed rerank by design; a report must not."""

    rerank_fallbacks = 0

    async def search(self, *args, **kwargs):
        results = await super().search(*args, **kwargs)
        self.rerank_fallbacks += any(not r.metadata["_rerank_succeeded"] for r in results)
        return results


def build_search(session, embedding, reranker: RerankerService | None = None) -> _CountingSearch:
    return _CountingSearch(
        query_embed_service=embedding,
        vector_repo=VectorSearchRepository(session),
        fts_repo=FullTextSearchRepository(session),
        reranker=reranker or get_reranker_service(),
        use_cache=False,
    )


# ---------------------------------------------------------------------------
# Corpus
# ---------------------------------------------------------------------------


def load_questions(limit: int | None = None) -> list[dict]:
    rows = [json.loads(line) for line in QUESTIONS.read_text(encoding="utf-8").splitlines() if line]
    # A limited run still has to cover every kind, so take evenly spaced rows.
    if not limit or limit >= len(rows):
        return rows
    return [rows[i * len(rows) // limit] for i in range(limit)]


def corpus_files() -> list[Path]:
    return sorted(DOCS.rglob("*.md"))


def chunk_file(path: Path) -> list[dict]:
    """The production parse + chunk steps for one markdown file."""
    parsed = parser_registry.get("text/markdown").parse(
        uuid.uuid4(), path.read_bytes(), "text/markdown"
    )
    return chunk_text(parsed.text, DEFAULT_CHUNKING_CONFIG, dict(parsed.metadata))


async def index_corpus(db, tenant_id: uuid.UUID, user_id: uuid.UUID, *, embed: bool) -> dict:
    """Index ``Docs/`` for the eval tenant. Returns ``{document id: relative path}``."""
    now = datetime.now(UTC)
    chunks = ChunkRepository(db)
    embedder = EmbedDocumentChunksService(build_embedding_provider(), chunks) if embed else None
    names: dict[uuid.UUID, str] = {}
    for path in corpus_files():
        name = path.relative_to(DOCS).as_posix()
        document = DocumentModel(
            tenant_id=tenant_id, created_by=user_id, title=name, source_type="upload",
            status="indexed", mime_type="text/markdown", created_at=now,
        )
        db.add(document)
        db.flush()
        chunks.replace_all(
            [
                Chunk(
                    document_id=document.id, tenant_id=tenant_id, content=raw["content"],
                    chunk_index=i, token_count=raw["token_count"], metadata=raw["metadata"],
                    created_at=now,
                )
                for i, raw in enumerate(chunk_file(path))
            ],
            document_id=document.id,
            tenant_id=tenant_id,
        )
        if embedder:
            await embedder.embed_document(document.id, tenant_id)
        db.commit()
        names[document.id] = name
    return names


def create_tenant(db) -> tuple[uuid.UUID, uuid.UUID]:
    now = datetime.now(UTC)
    tenant = TenantModel(
        name="Eval run", slug=f"eval-{uuid.uuid4().hex[:12]}", created_at=now, updated_at=now
    )
    db.add(tenant)
    db.flush()
    user = UserModel(
        tenant_id=tenant.id, email="eval@example.com", role="owner", created_at=now,
        updated_at=now,
        password_hash="!",  # not a bcrypt hash: nobody can log in as this user
    )
    db.add(user)
    db.commit()
    return tenant.id, user.id


def delete_tenant(db, tenant_id: uuid.UUID) -> None:
    db.rollback()
    # documents.created_by is ON DELETE RESTRICT, so documents go before the user does.
    db.query(DocumentModel).filter_by(tenant_id=tenant_id).delete()
    db.query(TenantModel).filter_by(id=tenant_id).delete()
    db.commit()


# ---------------------------------------------------------------------------
# Suites
# ---------------------------------------------------------------------------


def build_strategies(session, tenant_id: uuid.UUID, names: list[str], k: int) -> dict:
    """``{strategy: async question -> SearchResult[]}``, all on production classes."""
    embedding = _StrictQueryEmbedding(build_embedding_provider()) if names != ["keyword"] else None

    async def keyword(question):
        return await FullTextSearchRepository(session).search_by_keyword(tenant_id, question, k)

    async def vector(question):
        return await VectorSearchRepository(session).search_by_vector(
            tenant_id, await embedding.embed_query(question), k
        )

    def pipeline(reranker):
        service = build_search(session, embedding, reranker)
        return lambda question: service.search(tenant_id, question)

    available = {
        "keyword": lambda: keyword,
        "vector": lambda: vector,
        "hybrid": lambda: pipeline(RerankerService(IdentityReranker())),
        "hybrid_rerank": lambda: pipeline(None),  # None = whatever RERANKER_PROVIDER selects
    }
    return {name: available[name]() for name in names}


async def run_retrieval(db, args) -> dict:
    names = args.strategies.split(",")
    unknown = set(names) - set(STRATEGIES)
    if unknown:
        raise SystemExit(f"unknown strategies {sorted(unknown)}; choose from {STRATEGIES}")
    questions = [q for q in load_questions(args.limit) if q["answers"]]
    k = settings.FINAL_TOP_K
    tenant_id, user_id = create_tenant(db)
    try:
        documents = await index_corpus(db, tenant_id, user_id, embed=names != ["keyword"])
        rows: dict[str, dict] = {name: {} for name in names}
        fallbacks = 0
        async with AsyncSessionLocal() as session:
            strategies = build_strategies(session, tenant_id, names, k)
            for q in questions:
                for name, search in strategies.items():
                    results = await search(q["question"])
                    hits = [(documents[r.document_id], r.content) for r in results]
                    rows[name][q["id"]] = {
                        **score_retrieval(q["answers"], hits, k),
                        "retrieved": [doc for doc, _ in hits],
                    }
                    if name == "hybrid_rerank":
                        # The service hides a failed rerank by design; an eval must not.
                        fallbacks += any(
                            not (r.metadata or {}).get("_rerank_succeeded", True) for r in results
                        )
                if "hybrid_rerank" in names:
                    await asyncio.sleep(args.pause)
    finally:
        delete_tenant(db, tenant_id)

    kinds = {q["id"]: q["kind"] for q in questions}
    llm = get_conversation_llm_provider() if "hybrid_rerank" in names else None
    return {
        "k": k,
        "questions": len(questions),
        "documents": len(documents),
        "embedding_model": build_embedding_provider().model if names != ["keyword"] else None,
        "reranker": f"{settings.RERANKER_PROVIDER}:{llm.model}" if llm else None,
        "rerank_fallbacks": fallbacks if llm else None,
        "strategies": {
            name: {
                "metrics": summarise(scores, kinds),
                "vs_vector": compare(rows.get("vector"), scores) if name != "vector" else None,
                "per_question": scores,
            }
            for name, scores in rows.items()
        },
    }


def summarise(scores: dict[str, dict], kinds: dict[str, str]) -> dict:
    values = list(scores.values())
    by_kind = defaultdict(list)
    for question_id, score in scores.items():
        by_kind[kinds[question_id]].append(score["doc_hit"])
    return {
        **{m: mean([v[m] for v in values]) for m in ("doc_hit", "passage_hit", "doc_recall", "mrr")},
        "doc_hit_ci95": wilson(sum(v["doc_hit"] for v in values), len(values)),
        "doc_hit_by_kind": {kind: mean(hits) for kind, hits in sorted(by_kind.items())},
    }


def compare(baseline: dict | None, scores: dict) -> dict | None:
    if not baseline:
        return None
    fixes, breaks = fixes_and_breaks(
        {q: s["passage_hit"] for q, s in baseline.items()},
        {q: s["passage_hit"] for q, s in scores.items()},
    )
    return {"fixes": fixes, "breaks": breaks}


async def run_answers(db, args) -> dict:
    """Ask the production chat service, then grade what it wrote."""
    questions = load_questions(args.limit)
    llm = get_conversation_llm_provider()  # writes the answers and grades them
    judge_model = args.judge_model or llm.model
    tenant_id, user_id = create_tenant(db)
    cases = []
    try:
        documents = await index_corpus(db, tenant_id, user_id, embed=True)
        async with AsyncSessionLocal() as session:
            search = build_search(session, _StrictQueryEmbedding(build_embedding_provider()))
            chat = AnswerQueryService(
                llm_provider=llm, search_service=search, db=db, model_name=llm.model
            )
            for q in questions:
                answer, sources = "", []
                async for event in chat.stream_answer(
                    tenant_id=tenant_id, conversation_id=uuid.uuid4(), user_id=user_id,
                    query=q["question"],
                ):
                    if event["kind"] == "token":
                        answer += event["content"]
                    else:
                        c = event["citation"]
                        # The whole chunk, as the model read it: the excerpt is shorter.
                        text = db.get(DocumentChunkModel, c.chunk_id).content
                        sources.append({"doc": documents[c.document_id], "text": text})
                await asyncio.sleep(args.pause)
                verdict = await grade(llm, judge_model, q, answer, sources)
                await asyncio.sleep(args.pause)
                cited = [sources[n - 1] for n in sorted(cited_sources(answer, len(sources)))]
                cases.append({
                    "id": q["id"], "kind": q["kind"], "question": q["question"],
                    "reference": q["reference"], "answer": answer, "sources": sources,
                    "cites_evidence": any(
                        holds_evidence(q["answers"], s["doc"], s["text"]) for s in cited
                    ),
                    "judge": verdict,
                    "human_correct": None,  # fill in true/false by hand, then run `agreement`
                })
                print(f"{q['id']}: {'judge error' if not verdict else verdict}", file=sys.stderr)
    finally:
        delete_tenant(db, tenant_id)

    graded = [c for c in cases if c["judge"]]
    answerable = [c for c in graded if c["kind"] != "none"]
    unanswerable = [c for c in graded if c["kind"] == "none"]
    claims = sum(c["judge"]["claims"] for c in graded)
    return {
        "answer_model": chat.model_name,
        "judge_model": judge_model,
        "judge_errors": len(cases) - len(graded),
        "rerank_fallbacks": search.rerank_fallbacks,
        "metrics": {
            "correct": mean([float(c["judge"]["correct"]) for c in answerable]),
            "correct_ci95": wilson(sum(c["judge"]["correct"] for c in answerable), len(answerable)),
            "faithfulness": round(sum(c["judge"]["supported"] for c in graded) / claims, 4)
            if claims else None,
            "claims": claims,
            "cites_evidence": mean([float(c["cites_evidence"]) for c in answerable]),
            "wrongly_refused": mean([float(c["judge"]["refused"]) for c in answerable]),
            "refused_unanswerable": mean([float(c["judge"]["refused"]) for c in unanswerable]),
        },
        "cases": cases,
    }


async def grade(judge, model: str, q: dict, answer: str, sources: list[dict]) -> dict | None:
    source_text = "\n\n".join(f"[{i}] {s['text']}" for i, s in enumerate(sources, 1))
    messages = [
        SimpleNamespace(role="system", content=JUDGE_PROMPT),
        SimpleNamespace(
            role="user",
            content=(
                f"QUESTION: {q['question']}\n\nREFERENCE: {q['reference'] or 'NONE'}\n\n"
                f"SOURCES:\n{source_text or 'none'}\n\nANSWER:\n{answer}"
            ),
        ),
    ]
    for _ in range(2):
        try:
            return parse_verdict(await judge.complete(messages, model=model, temperature=0.0))
        except (ValueError, KeyError, TypeError) as exc:  # malformed reply, not an outage
            print(f"{q['id']}: judge reply unusable ({exc})", file=sys.stderr)
    return None


def run_agreement(path: Path) -> str:
    """How often the judge agrees with the cases a person has checked."""
    cases = [
        c for c in json.loads(path.read_text(encoding="utf-8"))["cases"]
        if c["human_correct"] is not None and c["judge"]
    ]
    if not cases:
        raise SystemExit(f"No hand-checked cases: set human_correct to true/false in {path}")
    wrong = [c["id"] for c in cases if c["human_correct"] != c["judge"]["correct"]]
    return f"Judge agrees with a person on {len(cases) - len(wrong)}/{len(cases)}; differs on {wrong}"


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------


def _hash(paths: list[Path]) -> str:
    digest = hashlib.sha256()
    for path in paths:
        digest.update(path.read_bytes().replace(b"\r\n", b"\n"))
    return digest.hexdigest()[:12]


def save(suite: str, report: dict) -> Path:
    commit = subprocess.run(
        ["git", "rev-parse", "--short", "HEAD"], cwd=BACKEND, capture_output=True, text=True
    ).stdout.strip()
    now = datetime.now(UTC)
    report = {
        "suite": suite, "generated_at": now.isoformat(timespec="seconds"), "git_commit": commit,
        "questions_sha": _hash([QUESTIONS]), "corpus_sha": _hash(corpus_files()), **report,
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    path = RESULTS / f"{suite}_{now:%Y-%m-%d}_{commit or 'nogit'}.json"
    path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    return path


def as_markdown(suite: str, report: dict) -> str:
    def pct(value) -> str:
        return "n/a" if value is None else f"{value:.1%}"

    if suite == "answers":
        rows = "\n".join(
            f"| {name} | {value if name in ('claims', 'correct_ci95') else pct(value)} |"
            for name, value in report["metrics"].items()
        )
        return (
            f"### Answers ({len(report['cases'])} questions, {report['answer_model']}, "
            f"judge {report['judge_model']}, {report['judge_errors']} judge errors, "
            f"{report['rerank_fallbacks']} failed reranks)\n\n"
            f"| Metric | Value |\n|---|---|\n{rows}\n"
        )
    lines = [
        f"### Retrieval@{report['k']} ({report['questions']} questions, "
        f"{report['documents']} documents)\n",
        "| Strategy | Right document | 95% CI | Right passage | Recall | MRR | vs vector |",
        "|---|---|---|---|---|---|---|",
    ]
    for name, data in report["strategies"].items():
        m, versus = data["metrics"], data["vs_vector"]
        low, high = m["doc_hit_ci95"]
        delta = f"+{versus['fixes']} / -{versus['breaks']}" if versus else ""
        lines.append(
            f"| {name} | {pct(m['doc_hit'])} | {low:.0%} to {high:.0%} | {pct(m['passage_hit'])} "
            f"| {pct(m['doc_recall'])} | {m['mrr']:.3f} | {delta} |"
        )
    if report["rerank_fallbacks"]:
        lines.append(f"\nReranking failed on {report['rerank_fallbacks']} questions (fused order used).")
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate the real Cortex search and answers.")
    suites = parser.add_subparsers(dest="suite", required=True)
    for name in ("retrieval", "answers"):
        suite = suites.add_parser(name)
        suite.add_argument("--limit", type=int, help="ask only this many questions")
        suite.add_argument("--pause", type=float, default=1.5,
                           help="seconds to wait after each answer and each grade (free tier: 40 requests/min)")
    suites.choices["retrieval"].add_argument("--strategies", default=",".join(STRATEGIES))
    suites.choices["retrieval"].add_argument(
        "--fail-under", type=float,
        help="exit 1 if the last strategy finds the right document less often than this",
    )
    suites.choices["answers"].add_argument("--judge-model")
    suites.add_parser("agreement").add_argument("results", type=Path)
    args = parser.parse_args()

    if args.suite == "agreement":
        print(run_agreement(args.results))
        return 0

    run = run_retrieval if args.suite == "retrieval" else run_answers
    with SessionLocal() as db:
        report = asyncio.run(run(db, args))
    path = save(args.suite, report)
    summary = as_markdown(args.suite, report)
    print(f"{summary}\nWrote {path}")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(summary + "\n")
    if args.suite == "retrieval" and args.fail_under is not None:
        last = args.strategies.split(",")[-1]
        score = report["strategies"][last]["metrics"]["doc_hit"]
        if score < args.fail_under:
            print(f"FAIL: {last} found the right document {score:.1%} < {args.fail_under:.1%}")
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
