import asyncio
import logging
import uuid
from typing import Any, BinaryIO, Protocol

from src.core.cache import get_cache, set_cache
from src.ingestion.application.validators import FileValidator
from src.ingestion.domain.entities import Document, DocumentStatus
from src.ingestion.infrastructure.repositories import DocumentRepository
from src.ingestion.infrastructure.storage import ObjectStorage
from src.shared.exceptions import NotFoundException

logger = logging.getLogger(__name__)


class QueueClient(Protocol):
    """The queue that the services need, so that they do not depend on Arq.

    ``ArqQueue`` in the infrastructure layer implements it.
    """

    async def enqueue(self, task_name: str, **kwargs: Any) -> None:
        ...


class CreateDocumentService:
    """Stores an uploaded file and queues it for the worker."""

    def __init__(
        self,
        repository: DocumentRepository,
        storage: ObjectStorage,
        queue: QueueClient | None = None,
    ):
        self.repository = repository
        self.storage = storage
        self._queue = queue

    async def execute(
        self,
        tenant_id: uuid.UUID,
        created_by: uuid.UUID,
        filename: str,
        mime_type: str,
        file_obj: BinaryIO,
        *,
        source_type: str = "upload",
        title: str | None = None,
    ) -> Document:
        import io
        import os
        import re

        from src.core.config import settings

        # Check the size first: an oversized body must not be read into memory.
        file_obj.seek(0, os.SEEK_END)
        if file_obj.tell() > settings.MAX_DOCUMENT_SIZE_BYTES:
            FileValidator.validate_file(filename=filename, mime_type=mime_type, file_obj=file_obj)
        file_obj.seek(0)
        file_bytes = file_obj.read()
        buffered = io.BytesIO(file_bytes)

        FileValidator.validate_file(filename=filename, mime_type=mime_type, file_obj=buffered)
        buffered.seek(0)

        document = Document.create(
            tenant_id=tenant_id,
            source_type=source_type,
            title=title or filename,
            mime_type=mime_type,
            created_by=created_by,
        )
        persisted = self.repository.create(document)

        # tenants/{tenant_id}/documents/{document_id}/original/{filename}
        # The original name stays the title; the key gets a sanitised copy.
        safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", os.path.basename(filename))[:200] or "file"
        object_key = f"tenants/{tenant_id}/documents/{persisted.id}/original/{safe_name}"

        try:
            storage_uri = await asyncio.to_thread(
                self.storage.upload, data=buffered, uri=object_key, content_type=mime_type
            )
        except Exception as exc:
            # The row is rolled back with the request: the user got an error.
            logger.error("Failed to upload document %s: %s", persisted.id, exc)
            raise

        self.repository.update_storage_uri(
            persisted.id, tenant_id=tenant_id, storage_uri=storage_uri
        )
        persisted.set_storage_uri(storage_uri)

        # Commit before the enqueue: a fast worker must be able to see the row.
        self.repository.commit()
        if self._queue is not None:
            try:
                await self._queue.enqueue(
                    "ingest_document_task",
                    document_id=str(persisted.id),
                    tenant_id=str(tenant_id),
                )
                logger.info("Enqueued ingestion task for document %s", persisted.id)
            except Exception as enqueue_err:
                logger.warning("Failed to enqueue ingestion task: %s", enqueue_err)

        return persisted


class ListDocumentsService:
    def __init__(self, repository: DocumentRepository):
        self.repository = repository

    def execute(
        self,
        tenant_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
        status: DocumentStatus | None = None,
    ) -> tuple[list[Document], int]:
        documents = self.repository.list(
            tenant_id=tenant_id, limit=limit, offset=offset, status=status
        )
        total = self.repository.count(tenant_id=tenant_id, status=status)
        return list(documents), total


class GetDocumentService:
    def __init__(self, repository: DocumentRepository):
        self.repository = repository

    def execute(self, tenant_id: uuid.UUID, document_id: uuid.UUID) -> Document:
        document = self.repository.get_by_id(document_id, tenant_id=tenant_id)
        if not document:
            raise NotFoundException(
                message="Document not found.",
                code=404,
                data={"document_id": str(document_id)},
            )
        return document


class GetDocumentStatusService:
    def __init__(self, repository: DocumentRepository):
        self.repository = repository

    async def execute(self, tenant_id: uuid.UUID, document_id: uuid.UUID) -> dict:
        """``{status, retry_count, last_error}``, cached: clients poll this."""
        cache_key = f"doc_status:{document_id}"
        cached: dict | None = await get_cache(cache_key)
        if cached and cached["tenant_id"] == str(tenant_id):
            return cached

        document = await asyncio.to_thread(
            GetDocumentService(self.repository).execute, tenant_id, document_id
        )
        status = {
            "tenant_id": str(tenant_id),
            "status": document.status.value,
            "retry_count": document.retry_count,
            "last_error": document.last_error,
        }
        await set_cache(cache_key, status, ttl_seconds=60)
        return status


class DeleteDocumentService:
    """Deletes the row, commits, then deletes the stored file.

    A file without a row is acceptable; a row without its file is not.
    """

    def __init__(self, repository: DocumentRepository, storage: ObjectStorage):
        self.repository = repository
        self.storage = storage

    def execute(self, tenant_id: uuid.UUID, document_id: uuid.UUID) -> None:
        document = self.repository.get_by_id(document_id, tenant_id=tenant_id)
        if not document:
            raise NotFoundException(
                message="Document not found.",
                code=404,
                data={"document_id": str(document_id)},
            )

        storage_uri = document.storage_uri

        self.repository.delete(document_id, tenant_id=tenant_id)
        self.repository.commit()
        if storage_uri:
            try:
                self.storage.delete(storage_uri)
            except Exception as exc:
                logger.error(
                    "Failed to clean up storage object %s for deleted document %s: %s",
                    storage_uri,
                    document_id,
                    exc,
                )
