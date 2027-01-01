"""Queue a stored document for processing again."""

from __future__ import annotations

import logging
import uuid

from src.core.cache import invalidate_cache
from src.ingestion.application.services import QueueClient
from src.ingestion.application.status_transition import DocumentStatusTransitionService
from src.ingestion.infrastructure.repositories import DocumentRepository

logger = logging.getLogger(__name__)


class ReprocessDocumentService:
    """Retries failed documents and processes indexed ones again.

    A failed enqueue is only logged: the document stays pending, and the user can
    retry it.
    """

    def __init__(
        self,
        repository: DocumentRepository,
        transition_service: DocumentStatusTransitionService,
        queue: QueueClient,
        session=None,
    ) -> None:
        self.repository = repository
        self.transition_service = transition_service
        self.queue = queue
        self._session = session

    async def execute_retry(self, document_id: uuid.UUID, *, tenant_id: uuid.UUID) -> None:
        self.transition_service.retry(document_id, tenant_id=tenant_id)
        self._commit()
        await self._enqueue(document_id, tenant_id=tenant_id)

    async def execute_reprocess(self, document_id: uuid.UUID, *, tenant_id: uuid.UUID) -> None:
        self.transition_service.reprocess(document_id, tenant_id=tenant_id)
        self._commit()
        await self._enqueue(document_id, tenant_id=tenant_id)

    def _commit(self) -> None:
        # The worker must see the new status, so commit before the enqueue.
        if self._session is not None:
            self._session.commit()

    async def _enqueue(self, document_id: uuid.UUID, *, tenant_id: uuid.UUID) -> None:
        await invalidate_cache(f"doc_status:{document_id}")
        try:
            await self.queue.enqueue(
                "ingest_document_task",
                document_id=str(document_id),
                tenant_id=str(tenant_id),
            )
        except Exception as err:
            logger.warning("Failed to enqueue reprocess task: %s", err)
