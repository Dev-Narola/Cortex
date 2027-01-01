"""Rerankers: ``LLMReranker`` scores passages with the chat model (ADR-0032),
``IdentityReranker`` keeps the order.
"""

from __future__ import annotations

import json
import logging
import re
from types import SimpleNamespace

from src.retrieval.domain.entities import SearchResult
from src.retrieval.domain.ports import RerankerPort

logger = logging.getLogger(__name__)


class IdentityReranker(RerankerPort):
    """Keeps the fused order and copies its score to ``rerank_score``."""

    async def rerank(
        self,
        query: str,
        documents: list[SearchResult],
    ) -> list[SearchResult]:
        for doc in documents:
            doc.rerank_score = doc.fusion_score or doc.score
        return list(documents)


class LLMReranker(RerankerPort):
    """
    Asks the chat model to score every passage from 0 to 10, in one call.

    Raises when the call fails or a passage has no score; ``RerankerService``
    then keeps the fused order.
    """

    provider = "llm"

    def __init__(self, llm, *, model: str | None = None, max_chars: int = 2_000) -> None:
        self._llm = llm
        self.model = model or getattr(llm, "model", "unknown")
        # Usage counts for the provider that served the call.
        self.provider = getattr(llm, "provider", "llm")
        self._max_chars = max_chars
        self.last_usage = None

    async def rerank(self, query: str, documents: list[SearchResult]) -> list[SearchResult]:
        if not documents:
            return []
        passages = "\n\n".join(
            f"[{i}] {d.content[: self._max_chars]}" for i, d in enumerate(documents)
        )
        # Plain objects with a role and content, so retrieval does not import the
        # conversation module.
        messages = [
            SimpleNamespace(
                role="system",
                content=(
                    "You are a search relevance judge. Score how well each passage "
                    "answers the query, 0 (irrelevant) to 10 (directly answers). "
                    'Reply with JSON only: {"scores": [{"id": 0, "score": 7}, ...]} '
                    "covering every passage id."
                ),
            ),
            SimpleNamespace(role="user", content=f"Query: {query}\n\nPassages:\n{passages}"),
        ]
        raw = await self._llm.complete(messages, temperature=0.0)
        self.last_usage = getattr(self._llm, "last_usage", None)
        scores = _parse_scores(raw, len(documents))
        for i, d in enumerate(documents):
            d.rerank_score = scores[i] / 10.0
        # The sort is stable: equal scores keep the fused order.
        return sorted(documents, key=lambda d: d.rerank_score, reverse=True)


def _parse_scores(raw: str, count: int) -> dict[int, float]:
    """Read ``{passage: score}`` from the reply; raise when a passage is missing."""
    match = re.search(r"\{.*\}", raw or "", re.DOTALL)
    if not match:
        raise ValueError("reranker reply contained no JSON object")
    items = json.loads(match.group(0)).get("scores", [])
    scores = {int(it["id"]): max(0.0, min(10.0, float(it["score"]))) for it in items}
    missing = set(range(count)) - scores.keys()
    if missing:
        raise ValueError(f"reranker reply missing ids {sorted(missing)}")
    return scores


__all__ = ["IdentityReranker", "LLMReranker"]
