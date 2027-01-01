"""Builds the search from its parts."""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from typing import Any

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from src.core.config import settings
from src.core.database import AsyncSessionLocal
from src.core.dependencies import get_async_db, get_db
from src.embedding.infrastructure.providers import build_embedding_provider
from src.observability.application.billable import recorder_for_session
from src.retrieval.application.query.hybrid_search import HybridSearchService
from src.retrieval.application.query.query_embedding import QueryEmbeddingService
from src.retrieval.application.query.reciprocal_rank_fusion import ReciprocalRankFusion
from src.retrieval.application.query.rerank_service import RerankerService
from src.retrieval.infrastructure.query.full_text_search_repository import FullTextSearchRepository
from src.retrieval.infrastructure.query.vector_search_repository import VectorSearchRepository
from src.retrieval.infrastructure.reranker import IdentityReranker, LLMReranker


def get_reranker_service(billable=None) -> RerankerService:
    """The reranker named by ``RERANKER_PROVIDER``: ``llm`` or ``identity``."""
    kind = (settings.RERANKER_PROVIDER or "identity").lower()
    if kind == "llm":
        from src.core.dependencies import get_conversation_llm_provider

        return RerankerService(LLMReranker(get_conversation_llm_provider()), billable)
    if kind == "identity":
        return RerankerService(IdentityReranker(), billable)
    raise ValueError(f"unknown RERANKER_PROVIDER: {settings.RERANKER_PROVIDER!r} (llm|identity)")


def build_hybrid_search_service(
    db: AsyncSession,
    *,
    billable=None,
) -> HybridSearchService:
    """Build the search for every caller: REST, chat, agents and MCP.

    ``billable`` records the usage of the embedding and rerank calls; the caller
    commits it.
    """
    return HybridSearchService(
        query_embed_service=QueryEmbeddingService(provider=build_embedding_provider()),
        vector_repo=VectorSearchRepository(db),
        fts_repo=FullTextSearchRepository(db),
        reranker=get_reranker_service(billable),
        fusion=ReciprocalRankFusion(),
        billable=billable,
    )


def get_hybrid_search_service(
    db: AsyncSession = Depends(get_async_db),
    sync_db: Session = Depends(get_db),
) -> Iterator[HybridSearchService]:
    yield build_hybrid_search_service(db, billable=recorder_for_session(sync_db))
    sync_db.commit()  # the usage events of this search


async def search_documents(
    tenant_id: uuid.UUID, query: str, *, limit: int, usage_db: Session
) -> list[dict[str, Any]]:
    """One search on its own async session, for agents and MCP. The usage events
    go to ``usage_db``; the caller commits it."""
    async with AsyncSessionLocal() as db:
        service = build_hybrid_search_service(db, billable=recorder_for_session(usage_db))
        results = await service.search(tenant_id, query, limit=limit)
    return [
        {
            "document_id": str(r.document_id),
            "chunk_id": str(r.chunk_id),
            "document_title": r.document_title,
            "chunk_index": r.chunk_index,
            "content": r.content,
            "score": r.rerank_score or r.score,
        }
        for r in results
    ]


__all__ = [
    "build_hybrid_search_service",
    "get_hybrid_search_service",
    "get_reranker_service",
    "search_documents",
]
