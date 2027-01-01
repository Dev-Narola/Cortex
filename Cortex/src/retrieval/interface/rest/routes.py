"""REST API of the search. It needs a login token; API keys search through MCP."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from src.core.config import settings
from src.core.dependencies import get_current_user, require_admin
from src.retrieval.application.query.hybrid_search import HybridSearchService
from src.retrieval.dependencies import get_hybrid_search_service
from src.retrieval.domain.entities import SearchResult

router = APIRouter(prefix="/search", tags=["search"])


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2048)
    limit: int = Field(default=settings.FINAL_TOP_K, ge=1, le=settings.FUSION_TOP_K)


class SearchResultSchema(BaseModel):
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    content: str
    score: float
    document_title: str | None = None
    chunk_index: int
    metadata: dict


class SearchResultDebugSchema(SearchResultSchema):
    """A result with the score of each search step."""

    vector_score: float = 0.0
    keyword_score: float = 0.0
    fusion_score: float = 0.0
    rerank_score: float = 0.0
    rerank_succeeded: bool = True


class SearchResponse(BaseModel):
    results: list[SearchResultSchema]
    query: str
    tenant_id: uuid.UUID


class SearchDebugResponse(BaseModel):
    results: list[SearchResultDebugSchema]
    query: str
    tenant_id: uuid.UUID
    rerank_succeeded: bool


def _to_schema(r: SearchResult) -> SearchResultSchema:
    return SearchResultSchema(
        chunk_id=r.chunk_id,
        document_id=r.document_id,
        content=r.content,
        # The score that produced this order; the fused score when reranking failed.
        score=r.rerank_score or r.score,
        document_title=r.document_title,
        chunk_index=r.chunk_index,
        metadata=r.metadata or {},
    )


def _to_debug_schema(r: SearchResult) -> SearchResultDebugSchema:
    return SearchResultDebugSchema(
        **_to_schema(r).model_dump(),
        vector_score=r.vector_score,
        keyword_score=r.keyword_score,
        fusion_score=r.fusion_score,
        rerank_score=r.rerank_score,
        rerank_succeeded=bool((r.metadata or {}).get("_rerank_succeeded", True)),
    )


@router.post(
    "",
    response_model=SearchResponse,
    summary="Hybrid (vector + keyword) search over the tenant's documents",
)
async def search(
    payload: SearchRequest,
    user_tenant: tuple[Any, Any] = Depends(get_current_user),
    search_service: HybridSearchService = Depends(get_hybrid_search_service),
) -> SearchResponse:
    """
    Search the workspace's documents by meaning and by keywords.

    The best passages come first.
    """
    _, tenant = user_tenant
    results = await search_service.search(
        tenant_id=tenant.id, query=payload.query, limit=payload.limit
    )
    return SearchResponse(
        results=[_to_schema(r) for r in results],
        query=payload.query,
        tenant_id=tenant.id,
    )


@router.post(
    "/debug",
    response_model=SearchDebugResponse,
    summary="Hybrid search with per-stage scores (vector / keyword / fusion / rerank)",
)
async def search_debug(
    payload: SearchRequest,
    user_tenant: tuple[Any, Any] = Depends(require_admin),
    search_service: HybridSearchService = Depends(get_hybrid_search_service),
) -> SearchDebugResponse:
    """
    Same as `POST /search`, with the score of each step. Admins only.

    Use it to see why a passage was found.
    """
    _, tenant = user_tenant
    results = await search_service.search(
        tenant_id=tenant.id,
        query=payload.query,
        limit=payload.limit,
    )
    rerank_succeeded = all(
        bool((r.metadata or {}).get("_rerank_succeeded", True)) for r in results
    )
    return SearchDebugResponse(
        results=[_to_debug_schema(r) for r in results],
        query=payload.query,
        tenant_id=tenant.id,
        rerank_succeeded=rerank_succeeded,
    )


@router.get("/health", summary="Cheap retrieval-system probe")
async def search_health() -> dict:
    """Answers when the search API is up. It does not check the database."""
    return {"status": "ok", "module": "retrieval"}


__all__ = ["router"]
