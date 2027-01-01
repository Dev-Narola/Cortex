"""Hybrid search: vector and keyword results, merged and then reranked.

Results are cached per tenant. The key holds the tenant's search version, which
changes with the tenant's documents, so old results are no longer found.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import uuid

from src.core.cache import get_cache, get_search_version, set_cache
from src.core.config import settings
from src.embedding.domain.errors import EmbeddingError
from src.retrieval.application.query.query_embedding import QueryEmbeddingService
from src.retrieval.application.query.reciprocal_rank_fusion import ReciprocalRankFusion
from src.retrieval.application.query.rerank_service import RerankerService
from src.retrieval.domain.entities import SearchResult
from src.retrieval.infrastructure.query.full_text_search_repository import FullTextSearchRepository
from src.retrieval.infrastructure.query.vector_search_repository import VectorSearchRepository

logger = logging.getLogger(__name__)


class HybridSearchService:
    """Runs one search from query to ranked results."""

    def __init__(
        self,
        query_embed_service: QueryEmbeddingService,
        vector_repo: VectorSearchRepository,
        fts_repo: FullTextSearchRepository,
        reranker: RerankerService | None = None,
        fusion: ReciprocalRankFusion | None = None,
        vector_top_k: int | None = None,
        keyword_top_k: int | None = None,
        fusion_top_k: int | None = None,
        rerank_top_k: int | None = None,
        final_top_k: int | None = None,
        use_cache: bool = True,
        billable=None,
    ) -> None:
        self._query_embed_service = query_embed_service
        self._vector_repo = vector_repo
        self._fts_repo = fts_repo
        self._reranker: RerankerService | None = reranker
        self._fusion = fusion or ReciprocalRankFusion(k=settings.RRF_K)
        self._vector_top_k = vector_top_k or settings.VECTOR_TOP_K
        self._keyword_top_k = keyword_top_k or settings.KEYWORD_TOP_K
        self._fusion_top_k = fusion_top_k or settings.FUSION_TOP_K
        self._rerank_top_k = rerank_top_k or settings.RERANK_TOP_K
        self._final_top_k = final_top_k or settings.FINAL_TOP_K
        self._use_cache = use_cache
        self._billable = billable

    async def search(
        self,
        tenant_id: uuid.UUID,
        query: str,
        *,
        limit: int | None = None,
        tenant_search_version: int | None = None,
    ) -> list[SearchResult]:
        """
        Return the best chunks for ``query``, best first.

        ``limit`` defaults to ``FINAL_TOP_K``; more than ``FUSION_TOP_K`` results
        are never returned.
        """
        if not query or not query.strip():
            return []
        limit = limit or self._final_top_k

        if tenant_search_version is None:
            tenant_search_version = await get_search_version(tenant_id)
        cache_key = self._cache_key(tenant_id, query, tenant_search_version, limit)
        if self._use_cache:
            cached = await get_cache(cache_key)
            if cached is not None:
                return self._decode_results(cached)

        # When the embedding API fails, keyword search still works: use it alone
        # and do not cache the result.
        embedded = True
        vector_results: list[SearchResult] = []
        try:
            query_vector = await self._query_embed_service.embed_query(query)
        except EmbeddingError as exc:
            embedded = False
            logger.error("Query embedding failed; using keyword search only: %s", exc)
        else:
            self._record_query_embedding(tenant_id)
            vector_results = await self._vector_repo.search_by_vector(
                tenant_id=tenant_id,
                query_embedding=query_vector,
                limit=self._vector_top_k,
            )

        keyword_results = await self._fts_repo.search_by_keyword(
            tenant_id=tenant_id,
            query=query,
            limit=self._keyword_top_k,
        )

        fused = self._fusion.fuse(
            vector_results=vector_results,
            keyword_results=keyword_results,
            limit=self._fusion_top_k,
        )

        final: list[SearchResult]
        rerank_succeeded = True
        if self._reranker and fused:
            try:
                # Only the best candidates are reranked; the others stay behind them.
                head = fused[: self._rerank_top_k]
                tail = fused[self._rerank_top_k :]
                reranked_head = await asyncio.wait_for(
                    self._reranker.rerank(query, head, tenant_id=tenant_id),
                    settings.RERANKER_TIMEOUT,
                )
                rerank_succeeded = self._reranker.last_rerank_succeeded
                final = (reranked_head + tail)[:limit]
            except Exception as exc:  # noqa: BLE001 - reranker is best-effort
                logger.warning(
                    "Reranker failed for tenant=%s (%s: %s); keeping the fused ranking.",
                    tenant_id,
                    type(exc).__name__,
                    exc,
                )
                rerank_succeeded = False
                final = fused[:limit]
        else:
            final = fused[:limit]

        # The debug route shows this flag.
        for r in final:
            r.metadata = dict(r.metadata or {})
            r.metadata.setdefault("_rerank_succeeded", rerank_succeeded)

        # A result from a fallback is not cached.
        if self._use_cache and embedded and rerank_succeeded:
            await set_cache(
                cache_key,
                self._encode_results(final),
                ttl_seconds=settings.SEARCH_RESULT_CACHE_TTL_SECONDS,
            )

        return final

    def _record_query_embedding(self, tenant_id: uuid.UUID) -> None:
        provider = getattr(self._query_embed_service, "_provider", None)
        usage = getattr(provider, "last_usage", None)
        if self._billable is None or usage is None:  # cache hit: no API call, no usage
            return
        self._billable.record_embedding(
            tenant_id=tenant_id,
            model=getattr(provider, "model", "unknown"),
            input_tokens=int(getattr(usage, "prompt_tokens", 0) or 0),
            vectors_produced=1,
            provider=getattr(provider, "provider", "unknown"),
            resource_id="query",
        )

    @staticmethod
    def _cache_key(
        tenant_id: uuid.UUID,
        query: str,
        tenant_search_version: int,
        limit: int,
    ) -> str:
        """The tenant id and its search version are part of the key, so tenants never
        share results and a new version drops all old ones."""
        qhash = hashlib.sha256(query.encode("utf-8")).hexdigest()
        return f"search:{tenant_id}:v{tenant_search_version}:{limit}:{qhash}"

    @staticmethod
    def _encode_results(results: list[SearchResult]) -> list[dict]:
        out: list[dict] = []
        for r in results:
            out.append(
                {
                    "chunk_id": str(r.chunk_id),
                    "document_id": str(r.document_id),
                    "tenant_id": str(r.tenant_id),
                    "content": r.content,
                    "score": r.score,
                    "source_type": r.source_type,
                    "document_title": r.document_title,
                    "chunk_index": r.chunk_index,
                    "metadata": r.metadata,
                    "vector_score": r.vector_score,
                    "keyword_score": r.keyword_score,
                    "fusion_score": r.fusion_score,
                    "rerank_score": r.rerank_score,
                }
            )
        return out

    @staticmethod
    def _decode_results(payload: list[dict]) -> list[SearchResult]:
        out: list[SearchResult] = []
        for d in payload:
            out.append(
                SearchResult(
                    chunk_id=uuid.UUID(d["chunk_id"]),
                    document_id=uuid.UUID(d["document_id"]),
                    tenant_id=uuid.UUID(d["tenant_id"]),
                    content=d["content"],
                    score=d["score"],
                    source_type=d["source_type"],
                    document_title=d.get("document_title"),
                    chunk_index=d.get("chunk_index", 0),
                    metadata=d.get("metadata") or {},
                    vector_score=d.get("vector_score", 0.0),
                    keyword_score=d.get("keyword_score", 0.0),
                    fusion_score=d.get("fusion_score", 0.0),
                    rerank_score=d.get("rerank_score", 0.0),
                )
            )
        return out


__all__ = ["HybridSearchService"]

