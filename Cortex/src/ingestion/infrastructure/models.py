"""Tables for documents, their chunks and the processing attempts.

The column types also work on SQLite, which the tests use.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from pgvector.sqlalchemy import HALFVEC
from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy import (
    Uuid as SAUuid,
)
from sqlalchemy.dialects.postgresql import TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import TypeDecorator

from src.core.database import Base
from src.identity.infrastructure.models import TenantModel, UserModel

# The values of ``DocumentStatus`` and ``SourceType``. The CHECK constraints below
# refuse anything else, whatever code wrote it.
_DOCUMENT_STATUS_VALUES = (
    "pending",
    "parsing",
    "chunking",
    "embedding",
    "indexed",
    "failed",
)
_SOURCE_TYPE_VALUES = ("upload", "url", "api")


class DocumentModel(Base):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
    )
    source_type: Mapped[str] = mapped_column(String(16), nullable=False, default="upload")
    title: Mapped[str] = mapped_column(String(512), nullable=False)
    storage_uri: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    mime_type: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_by: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at = mapped_column(DateTime(timezone=True), nullable=False)
    retry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_error: Mapped[str | None] = mapped_column(String(1024), nullable=True)

    tenant: Mapped[TenantModel] = relationship("TenantModel")
    created_by_user: Mapped[UserModel] = relationship("UserModel")

    __table_args__ = (
        # For the document list of a tenant, newest first.
        Index(
            "ix_documents_tenant_id_created_at",
            "tenant_id",
            "created_at",
        ),
        # A small index of the unfinished documents, which the worker looks for.
        Index(
            "ix_documents_pending_status",
            "status",
            postgresql_where=text("status != 'indexed'"),
            sqlite_where=text("status != 'indexed'"),
        ),
        CheckConstraint(
            f"status IN ({', '.join(repr(v) for v in _DOCUMENT_STATUS_VALUES)})",
            name="ck_documents_status",
        ),
        CheckConstraint(
            f"source_type IN ({', '.join(repr(v) for v in _SOURCE_TYPE_VALUES)})",
            name="ck_documents_source_type",
        ),
        CheckConstraint(
            "version >= 1",
            name="ck_documents_version_positive",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"DocumentModel(id={self.id!r}, tenant_id={self.tenant_id!r}, "
            f"title={self.title!r}, status={self.status!r})"
        )


# Width of ``document_chunks.embedding`` (halfvec: HNSW supports up to 4000
# dims). Must equal ``settings.EMBEDDING_DIMENSIONS``; checked at startup.
# Changing it needs a migration + re-embedding (see ADR-0032).
EMBEDDING_DIM = 2048


class TSVector(TypeDecorator):
    """TSVECTOR on PostgreSQL and a string on SQLite, so that the tests can run."""

    impl = String
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(TSVECTOR())
        else:
            return dialect.type_descriptor(String())


class DocumentChunkModel(Base):
    __tablename__ = "document_chunks"

    id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("documents.id", ondelete="CASCADE"),
        nullable=False,
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
    )
    content: Mapped[str] = mapped_column(String, nullable=False)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    token_count: Mapped[int] = mapped_column(Integer, nullable=False)
    # SQLAlchemy reserves the attribute name ``metadata``.
    chunk_metadata: Mapped[dict] = mapped_column("metadata", JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    embedding_model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    embedding_version: Mapped[str | None] = mapped_column(String(16), nullable=True)
    embedding: Mapped[list[float] | None] = mapped_column(HALFVEC(EMBEDDING_DIM), nullable=True)
    tsv = mapped_column(TSVector, nullable=True)

    __table_args__ = (
        UniqueConstraint("document_id", "chunk_index", name="uq_document_chunks_document_index"),
        Index("ix_document_chunks_tenant_document", "tenant_id", "document_id"),
        CheckConstraint("chunk_index >= 0", name="ck_document_chunks_chunk_index_positive"),
        CheckConstraint("token_count >= 0", name="ck_document_chunks_token_count_positive"),
    )

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"DocumentChunkModel(id={self.id!r}, document_id={self.document_id!r}, "
            f"chunk_index={self.chunk_index!r})"
        )


class DocumentProcessingAttemptModel(Base):
    __tablename__ = "document_processing_attempts"

    id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("documents.id", ondelete="CASCADE"),
        nullable=False,
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
    )
    attempt_number: Mapped[int] = mapped_column(Integer, nullable=False)
    # 'running' | 'succeeded' | 'failed'
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_processing_attempts_document", "document_id"),
        Index("ix_processing_attempts_tenant", "tenant_id", "document_id"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"DocumentProcessingAttemptModel(document_id={self.document_id!r}, "
            f"attempt={self.attempt_number!r}, status={self.status!r})"
        )


__all__ = ["DocumentModel", "DocumentChunkModel", "DocumentProcessingAttemptModel"]
