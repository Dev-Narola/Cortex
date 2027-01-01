"""Status changes that are requested for a stored document."""

from __future__ import annotations

import uuid

from src.ingestion.domain.entities import DocumentStatus
from src.ingestion.infrastructure.repositories import DocumentRepository
from src.shared.exceptions import NotFoundException, ValidationException


class DocumentStatusTransitionService:
    """Loads the document, checks that the change is allowed and writes it.

    The caller commits.
    """

    def __init__(self, repository: DocumentRepository) -> None:
        self._repository = repository

    def retry(self, document_id: uuid.UUID, *, tenant_id: uuid.UUID) -> None:
        """Set a failed document back to pending. The whole pipeline runs again.

        The old chunks stay until the worker replaces them.
        """
        document = self._repository.get_by_id(document_id, tenant_id=tenant_id)
        if document is None:
            raise NotFoundException(
                message="Document not found.",
                code=404,
                data={"document_id": str(document_id)},
            )

        # Pending is accepted too: if the enqueue after the upload failed, nothing
        # else would ever pick the document up.
        if document.status not in (DocumentStatus.FAILED, DocumentStatus.PENDING):
            raise ValidationException(
                message="Only failed or pending documents can be retried.",
                code=422,
                data={"current_status": document.status.value},
            )

        self._repository.update_status(
            document_id,
            tenant_id=tenant_id,
            status=DocumentStatus.PENDING,
        )

    def reprocess(self, document_id: uuid.UUID, *, tenant_id: uuid.UUID) -> None:
        """Set an indexed document back to pending and raise its version."""
        document = self._repository.get_by_id(document_id, tenant_id=tenant_id)
        if document is None:
            raise NotFoundException(
                message="Document not found.",
                code=404,
                data={"document_id": str(document_id)},
            )

        if document.status != DocumentStatus.INDEXED:
            raise ValidationException(
                message="Only indexed documents can be explicitly reprocessed.",
                code=422,
                data={"current_status": document.status.value},
            )

        self._repository.update_status(
            document_id,
            tenant_id=tenant_id,
            status=DocumentStatus.PENDING,
            bump_version=True,
        )
