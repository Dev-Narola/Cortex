"""Search by vector similarity (pgvector). Every query is for one tenant."""

from __future__ import annotations

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import settings
from src.ingestion.infrastructure.models import DocumentChunkModel, DocumentModel
from src.retrieval.domain.entities import SearchResult


class VectorSearchRepository:
    """Vector search over ``document_chunks``."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def search_by_vector(
        self,
        tenant_id: uuid.UUID,
        query_embedding: list[float],
        limit: int = 10,
    ) -> list[SearchResult]:
        """
        Return the chunks closest to ``query_embedding``, best first.

        The score is a similarity (higher is better), made from pgvector's cosine
        distance (lower is better).
        """
        # The HNSW index covers every tenant and Postgres filters its candidates
        # afterwards, so by default a small tenant could get no rows at all.
        # Iterative scan keeps reading the index until ``limit`` rows survive
        # the filter; ef_search below ``limit`` would also cap the result.
        await self._session.execute(
            select(
                func.set_config("hnsw.iterative_scan", "strict_order", True),
                func.set_config(
                    "hnsw.ef_search", str(max(limit, settings.HNSW_EF_SEARCH)), True
                ),
            )
        )
        distance_col = DocumentChunkModel.embedding.cosine_distance(
            query_embedding
        ).label("distance")

        stmt = (
            select(
                DocumentChunkModel.id,
                DocumentChunkModel.document_id,
                DocumentChunkModel.tenant_id,
                DocumentChunkModel.content,
                DocumentChunkModel.chunk_index,
                DocumentChunkModel.chunk_metadata,
                DocumentModel.title.label("document_title"),
                distance_col,
            )
            .select_from(
                DocumentChunkModel.__table__.join(
                    DocumentModel.__table__,
                    DocumentModel.id == DocumentChunkModel.document_id,
                    isouter=True,
                )
            )
            .where(DocumentChunkModel.tenant_id == tenant_id)
            # Chunks mid-embedding have no vector yet (distance NULL).
            .where(DocumentChunkModel.embedding.is_not(None))
            .order_by(distance_col.asc())
            .limit(limit)
        )

        rows = (await self._session.execute(stmt)).all()

        results: list[SearchResult] = []
        for row in rows:
            (
                chunk_id,
                document_id,
                row_tenant_id,
                content,
                chunk_index,
                chunk_metadata,
                document_title,
                distance,
            ) = row
            similarity = 1.0 - float(distance)
            results.append(
                SearchResult(
                    chunk_id=chunk_id,
                    document_id=document_id,
                    tenant_id=row_tenant_id,
                    content=content,
                    score=similarity,
                    source_type="vector",
                    document_title=document_title
                    or (chunk_metadata or {}).get("source", ""),
                    chunk_index=chunk_index,
                    metadata=chunk_metadata or {},
                    vector_score=similarity,
                )
            )
        return results


__all__ = ["VectorSearchRepository"]
