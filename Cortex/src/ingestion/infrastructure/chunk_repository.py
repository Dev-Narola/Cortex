"""Reads and writes the chunks of a document, always within one tenant."""

from __future__ import annotations

import uuid

from sqlalchemy import delete, insert
from sqlalchemy.orm import Session

from src.ingestion.domain.entities import Chunk
from src.ingestion.infrastructure.models import DocumentChunkModel


class ChunkRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def commit(self) -> None:
        self._session.commit()

    def replace_all(
        self,
        chunks: list[Chunk],
        *,
        document_id: uuid.UUID,
        tenant_id: uuid.UUID,
    ) -> int:
        """Delete all chunks of the document, insert the new ones, return their number.

        Both happen in the caller's transaction, so a repeated run never leaves
        duplicates or a mix of old and new chunks.
        """
        self._delete_all(document_id, tenant_id=tenant_id)

        if not chunks:
            return 0

        rows = [
            {
                "id": chunk.id,
                "document_id": chunk.document_id,
                "tenant_id": chunk.tenant_id,
                "content": chunk.content,
                "chunk_index": chunk.chunk_index,
                "token_count": chunk.token_count,
                "chunk_metadata": chunk.metadata,
                "created_at": chunk.created_at,
            }
            for chunk in chunks
        ]
        self._session.execute(insert(DocumentChunkModel), rows)
        self._session.flush()
        return len(rows)

    def _delete_all(self, document_id: uuid.UUID, *, tenant_id: uuid.UUID) -> int:
        from sqlalchemy import CursorResult

        stmt = (
            delete(DocumentChunkModel)
            .where(DocumentChunkModel.document_id == document_id)
            .where(DocumentChunkModel.tenant_id == tenant_id)
        )
        result = self._session.execute(stmt)
        if isinstance(result, CursorResult):
            return result.rowcount
        return 0

    def get_unembedded_chunks(
        self,
        document_id: uuid.UUID,
        *,
        tenant_id: uuid.UUID,
        limit: int = 100,
    ) -> list[Chunk]:
        """Return the next chunks without a vector, in document order."""
        from sqlalchemy import select

        stmt = (
            select(DocumentChunkModel)
            .where(DocumentChunkModel.document_id == document_id)
            .where(DocumentChunkModel.tenant_id == tenant_id)
            .where(DocumentChunkModel.embedding.is_(None))
            .order_by(DocumentChunkModel.chunk_index.asc())
            .limit(limit)
        )

        models = self._session.execute(stmt).scalars().all()
        return [
            Chunk(
                id=m.id,
                document_id=m.document_id,
                tenant_id=m.tenant_id,
                content=m.content,
                chunk_index=m.chunk_index,
                token_count=m.token_count,
                metadata=m.chunk_metadata,
                created_at=m.created_at,
            )
            for m in models
        ]

    def update_chunk_embeddings(
        self,
        document_id: uuid.UUID,
        *,
        tenant_id: uuid.UUID,
        updates: list[dict],
    ) -> None:
        """Each update has the keys ``id``, ``embedding``, ``embedding_model`` and
        ``embedding_version``."""
        from sqlalchemy import update

        for u in updates:
            stmt = (
                update(DocumentChunkModel)
                .where(DocumentChunkModel.id == u["id"])
                .where(DocumentChunkModel.document_id == document_id)
                .where(DocumentChunkModel.tenant_id == tenant_id)
                .values(
                    embedding=u["embedding"],
                    embedding_model=u["embedding_model"],
                    embedding_version=u["embedding_version"],
                )
            )
            self._session.execute(stmt)
        self._session.flush()


__all__ = ["ChunkRepository"]
