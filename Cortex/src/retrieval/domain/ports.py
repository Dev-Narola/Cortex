"""What the search needs from a reranker."""

from __future__ import annotations

from typing import Protocol

from src.retrieval.domain.entities import SearchResult


class RerankerPort(Protocol):
    """Orders search results by how well they answer the query."""

    async def rerank(
        self,
        query: str,
        documents: list[SearchResult]
    ) -> list[SearchResult]:
        """Return the documents, best first, with ``rerank_score`` set."""
        ...
