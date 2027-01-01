"""Scores search results and answers. ``scripts/run_evals.py`` does the I/O.

A question names the documents that answer it and quotes the sentence that
does (``evidence``). So a search result counts at two levels: the right
document, and the passage that really holds the answer. ``answers: []`` marks a
question that the documents cannot answer.
"""

from __future__ import annotations

import json
import math
import re
from typing import Any

_MARKUP = re.compile(r"[*_`|>#]+")
# [1], [Source 1], [1, 2], and the 【1】 or 【1†L3】 that gpt-oss models write.
_CITATION = re.compile(
    r"[\[【]\s*((?:source\s*)?\d+(?:\s*,\s*(?:source\s*)?\d+)*)\s*(?:†[^\]】]*)?[\]】]", re.IGNORECASE
)


def normalise(text: str) -> str:
    """Lower-case, drop markdown markup, collapse whitespace."""
    return " ".join(_MARKUP.sub(" ", text).lower().split())


def score_retrieval(answers: list[dict], hits: list[tuple[str, str]], k: int) -> dict[str, float]:
    """Score one answerable question. ``hits`` is ranked ``(document, chunk text)``."""
    docs = {a["doc"] for a in answers}
    top = hits[:k]
    ranks = [i for i, (doc, _) in enumerate(top, 1) if doc in docs]
    return {
        "doc_hit": float(bool(ranks)),
        "passage_hit": float(any(holds_evidence(answers, doc, text) for doc, text in top)),
        "doc_recall": len(docs & {doc for doc, _ in top}) / len(docs),
        "mrr": 1 / ranks[0] if ranks else 0.0,
    }


def holds_evidence(answers: list[dict], doc: str, text: str) -> bool:
    body = normalise(text)
    return any(a["doc"] == doc and normalise(a["evidence"]) in body for a in answers)


def cited_sources(answer: str, count: int) -> set[int]:
    """1-based source numbers the answer cites, ignoring numbers that don't exist."""
    numbers = (int(n) for group in _CITATION.findall(answer) for n in re.findall(r"\d+", group))
    return {n for n in numbers if 1 <= n <= count}


def parse_verdict(raw: str) -> dict[str, Any]:
    """Read the judge's JSON reply; raise if it is not the shape we asked for."""
    match = re.search(r"\{.*\}", raw or "", re.DOTALL)
    if not match:
        raise ValueError("judge reply contained no JSON object")
    data = json.loads(match.group(0))
    claims = [_boolean(c["supported"]) for c in data["claims"]]
    return {
        "refused": _boolean(data["refused"]),
        "correct": _boolean(data["correct"]),
        "claims": len(claims),
        "supported": sum(claims),
    }


def _boolean(value: Any) -> bool:
    if not isinstance(value, bool):
        raise ValueError(f"expected true/false, got {value!r}")
    return value


def mean(values: list[float]) -> float | None:
    """None, not 0, when nothing was measured: an empty run must not look like a score."""
    return round(sum(values) / len(values), 4) if values else None


def wilson(successes: float, n: int) -> tuple[float, float] | None:
    """95% confidence interval for a rate; keeps small question sets honest."""
    if not n:
        return None
    z, p = 1.96, successes / n
    centre = p + z * z / (2 * n)
    spread = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    denominator = 1 + z * z / n
    return round((centre - spread) / denominator, 4), round((centre + spread) / denominator, 4)


def fixes_and_breaks(baseline: dict[str, float], other: dict[str, float]) -> tuple[int, int]:
    """Questions ``other`` gets right that ``baseline`` misses, and the reverse."""
    shared = baseline.keys() & other.keys()
    return (
        sum(other[q] > baseline[q] for q in shared),
        sum(other[q] < baseline[q] for q in shared),
    )
