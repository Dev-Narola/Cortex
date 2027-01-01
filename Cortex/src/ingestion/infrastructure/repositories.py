"""Maps documents to rows. The caller commits.

Every method takes a tenant, so no caller can reach another tenant's document. The
exception is ``list_stuck``, which only the worker uses.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from src.core.database import rows_changed
from src.ingestion.domain.entities import (
    Document,
    DocumentStatus,
    SourceType,
)
from src.ingestion.infrastructure.models import DocumentModel, DocumentProcessingAttemptModel


def _as_utc(value: datetime) -> datetime:
    """SQLite, used in tests, drops the time zone; the domain requires one."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _document_to_model(document: Document) -> DocumentModel:
    return DocumentModel(
        id=document.id,
        tenant_id=document.tenant_id,
        source_type=document.source_type.value
        if isinstance(document.source_type, SourceType)
        else str(document.source_type),
        title=document.title,
        storage_uri=document.storage_uri,
        mime_type=document.mime_type,
        status=document.status.value
        if isinstance(document.status, DocumentStatus)
        else str(document.status),
        version=document.version,
        created_by=document.created_by,
        created_at=document.created_at,
    )


def _model_to_document(model: DocumentModel) -> Document:
    return Document.from_persistence(
        id=model.id,
        tenant_id=model.tenant_id,
        source_type=SourceType(model.source_type),
        title=model.title,
        storage_uri=model.storage_uri,
        mime_type=model.mime_type,
        status=DocumentStatus(model.status),
        version=model.version,
        created_by=model.created_by,
        created_at=_as_utc(model.created_at),
        retry_count=getattr(model, "retry_count", 0) or 0,
        last_error=getattr(model, "last_error", None),
    )


class DocumentRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, document: Document) -> Document:
        model = _document_to_model(document)
        self._session.add(model)
        self._session.flush()
        return _model_to_document(model)

    def delete(self, document_id: uuid.UUID, *, tenant_id: uuid.UUID) -> bool:
        """Return False if there is no such document in this tenant.

        A document of another tenant gets the same answer, so its existence stays
        secret.
        """
        model = self._session.get(DocumentModel, document_id)
        if model is None or model.tenant_id != tenant_id:
            return False
        self._session.delete(model)
        self._session.flush()
        return True

    def commit(self) -> None:
        self._session.commit()

    def list_stuck(self, *, older_than: datetime) -> list[Document]:
        """Documents of every tenant that are in progress although their last
        attempt began before ``older_than``."""
        last_attempt = (
            select(func.max(DocumentProcessingAttemptModel.started_at))
            .where(DocumentProcessingAttemptModel.document_id == DocumentModel.id)
            .scalar_subquery()
        )
        in_progress = (DocumentStatus.PARSING, DocumentStatus.CHUNKING, DocumentStatus.EMBEDDING)
        rows = self._session.scalars(
            select(DocumentModel).where(
                DocumentModel.status.in_([status.value for status in in_progress]),
                last_attempt < older_than,
            )
        )
        return [_model_to_document(row) for row in rows]

    def get_by_id(self, document_id: uuid.UUID, *, tenant_id: uuid.UUID) -> Document | None:
        """Return ``None`` too if the document belongs to another tenant."""
        model = self._session.get(DocumentModel, document_id)
        if model is None or model.tenant_id != tenant_id:
            return None
        return _model_to_document(model)

    def list(
        self,
        tenant_id: uuid.UUID,
        *,
        limit: int = 50,
        offset: int = 0,
        status: DocumentStatus | None = None,
    ) -> Sequence[Document]:
        """Newest first. The caller must limit the page size."""
        stmt = select(DocumentModel).where(DocumentModel.tenant_id == tenant_id)
        if status is not None:
            stmt = stmt.where(DocumentModel.status == status.value)
        stmt = stmt.order_by(DocumentModel.created_at.desc()).limit(limit).offset(offset)
        return [_model_to_document(m) for m in self._session.execute(stmt).scalars().all()]

    def count(self, tenant_id: uuid.UUID, *, status: DocumentStatus | None = None) -> int:
        stmt = select(func.count()).select_from(DocumentModel).where(
            DocumentModel.tenant_id == tenant_id
        )
        if status is not None:
            stmt = stmt.where(DocumentModel.status == status.value)
        return int(self._session.execute(stmt).scalar_one())

    def update_storage_uri(
        self,
        document_id: uuid.UUID,
        *,
        tenant_id: uuid.UUID,
        storage_uri: str,
    ) -> Document | None:
        model = self._session.get(DocumentModel, document_id)
        if model is None or model.tenant_id != tenant_id:
            return None
        model.storage_uri = storage_uri
        self._session.flush()
        return _model_to_document(model)

    def update_status(
        self,
        document_id: uuid.UUID,
        *,
        tenant_id: uuid.UUID,
        status: DocumentStatus | str,
        bump_version: bool = False,
    ) -> Document | None:
        """Set the status, whatever it was. ``claim`` is the safe way to take a document."""
        model = self._session.get(DocumentModel, document_id)
        if model is None or model.tenant_id != tenant_id:
            return None
        target_value = status.value if isinstance(status, DocumentStatus) else str(status)
        model.status = target_value
        if bump_version:
            model.version = model.version + 1
        self._session.flush()
        return _model_to_document(model)

    def claim(
        self,
        document_id: uuid.UUID,
        *,
        tenant_id: uuid.UUID,
        from_statuses: set[DocumentStatus],
        to_status: DocumentStatus,
    ) -> bool:
        """Compare-and-set the status in one UPDATE; False if another worker
        (or a finished run) already moved the document on."""
        stmt = (
            update(DocumentModel)
            .where(
                DocumentModel.id == document_id,
                DocumentModel.tenant_id == tenant_id,
                DocumentModel.status.in_([s.value for s in from_statuses]),
            )
            .values(status=to_status.value)
        )
        return rows_changed(self._session, stmt) == 1


__all__ = ["DocumentRepository"]
