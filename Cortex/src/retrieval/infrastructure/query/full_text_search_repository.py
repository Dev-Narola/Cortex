"""Search by keywords (PostgreSQL full text). Every query is for one tenant.

``ts_rank`` counts words but does not weigh rare ones more, so this is not BM25.
A database trigger fills the ``tsv`` column, always in English.
"""

from __future__ import annotations

import uuid

from sqlalchemy import Text, cast, desc, func, select
from sqlalchemy.dialects.postgresql import TSQUERY
from sqlalchemy.ext.asyncio import AsyncSession

from src.ingestion.infrastructure.models import DocumentChunkModel, DocumentModel
from src.retrieval.domain.entities import SearchResult


class FullTextSearchRepository:
    """Keyword search over ``document_chunks``."""

    def __init__(
        self,
        session: AsyncSession,
        language: str = "english",
    ) -> None:
        self._session = session
        self._language = language

    async def search_by_keyword(
        self,
        tenant_id: uuid.UUID,
        query: str,
        limit: int = 10,
    ) -> list[SearchResult]:
        if not query or not query.strip():
            return []

        # Match any word of the question: ``plainto_tsquery`` alone needs all of
        # them in one chunk, which real questions rarely have. ``ts_rank`` still
        # puts chunks with more of the words first.
        all_words = func.plainto_tsquery(self._language, query)
        ts_query = cast(func.replace(cast(all_words, Text), " & ", " | "), TSQUERY)
        rank_col = func.ts_rank(DocumentChunkModel.tsv, ts_query).label("rank")

        stmt = (
            select(
                DocumentChunkModel.id,
                DocumentChunkModel.document_id,
                DocumentChunkModel.tenant_id,
                DocumentChunkModel.content,
                DocumentChunkModel.chunk_index,
                DocumentChunkModel.chunk_metadata,
                DocumentModel.title.label("document_title"),
                rank_col,
            )
            .select_from(
                DocumentChunkModel.__table__.join(
                    DocumentModel.__table__,
                    DocumentModel.id == DocumentChunkModel.document_id,
                    isouter=True,
                )
            )
            .where(DocumentChunkModel.tenant_id == tenant_id)
            .where(DocumentChunkModel.tsv.op("@@")(ts_query))
            .order_by(desc(rank_col))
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
                rank,
            ) = row
            results.append(
                SearchResult(
                    chunk_id=chunk_id,
                    document_id=document_id,
                    tenant_id=row_tenant_id,
                    content=content,
                    score=float(rank),
                    source_type="keyword",
                    document_title=document_title
                    or (chunk_metadata or {}).get("source", ""),
                    chunk_index=chunk_index,
                    metadata=chunk_metadata or {},
                    keyword_score=float(rank),
                )
            )
        return results


__all__ = ["FullTextSearchRepository"]
