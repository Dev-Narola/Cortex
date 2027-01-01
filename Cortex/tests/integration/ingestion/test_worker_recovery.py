"""Ingestion recovery regressions (audit H10, M2, H15, reprocess-commit bug)."""

from __future__ import annotations

import asyncio
import time
import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, Mock, patch

import pytest
from arq import Retry

from src.core.config import settings
from src.ingestion.application.reprocess import ReprocessDocumentService
from src.ingestion.application.status_transition import DocumentStatusTransitionService
from src.ingestion.domain.entities import Document, DocumentStatus, SourceType
from src.ingestion.infrastructure.models import (
    DocumentChunkModel,
    DocumentModel,
    DocumentProcessingAttemptModel,
)
from src.ingestion.workers.dependencies import DocumentRepository
from src.ingestion.workers.tasks import (
    embed_chunks_task,
    fail_stuck_documents,
    ingest_document_task,
)


def _doc(db_session, make_tenant, status: DocumentStatus) -> tuple[Document, uuid.UUID]:
    tenant, user = make_tenant()
    doc = Document.create(
        tenant_id=tenant.id,
        source_type=SourceType.UPLOAD,
        title="notes.txt",
        mime_type="text/plain",
        created_by=user.id,
    )
    doc.set_storage_uri("s3://bucket/notes.txt")
    DocumentRepository(db_session).create(doc)
    db_session.query(DocumentModel).filter_by(id=doc.id).update({"status": status.value})
    db_session.commit()
    return doc, tenant.id


async def _run(
    db_session, doc, tenant_id, job_try: int, data=b"Cortex stores vectors in pgvector. " * 20
) -> dict:
    storage = Mock()
    storage.download.return_value = data
    with patch("src.ingestion.workers.tasks.get_db_session", return_value=db_session), \
         patch("src.ingestion.workers.tasks.get_storage", return_value=storage), \
         patch("src.ingestion.workers.tasks.invalidate_cache"):
        return await ingest_document_task(
            {"job_try": job_try}, document_id=str(doc.id), tenant_id=str(tenant_id)
        )


@pytest.mark.asyncio
async def test_retry_of_crashed_job_resumes_a_parsing_document(db_session, make_tenant):
    """The worker died after claiming the document; arq re-runs the job."""
    doc, tenant_id = _doc(db_session, make_tenant, DocumentStatus.PARSING)

    first = await _run(db_session, doc, tenant_id, job_try=2)
    assert first["status"] == "embedding"
    again = await _run(db_session, doc, tenant_id, job_try=2)
    assert again == {"status": "embedding", "document_id": str(doc.id)}  # no second pipeline run
    count = db_session.query(DocumentChunkModel).filter_by(document_id=doc.id).count()
    assert count == first["chunk_count"]


@pytest.mark.asyncio
async def test_first_try_never_steals_an_in_progress_document(db_session, make_tenant):
    doc, tenant_id = _doc(db_session, make_tenant, DocumentStatus.CHUNKING)
    result = await _run(db_session, doc, tenant_id, job_try=1)
    assert result["status"] == "skipped"
    assert db_session.get(DocumentModel, doc.id).status == "chunking"


@pytest.mark.asyncio
@pytest.mark.parametrize("task", [ingest_document_task, embed_chunks_task])
async def test_temporary_failure_retries_then_shows_as_failed(db_session, make_tenant, task):
    """A storage or provider blip is retried; the last try must not leave the document stuck."""
    start = DocumentStatus.PENDING if task is ingest_document_task else DocumentStatus.EMBEDDING
    doc, tenant_id = _doc(db_session, make_tenant, start)
    down = Mock(side_effect=ConnectionError("down"))

    async def run(job_try):
        with patch("src.ingestion.workers.tasks.get_db_session", return_value=db_session), \
             patch("src.ingestion.workers.tasks.get_storage", down), \
             patch("src.ingestion.workers.tasks.get_embedding_provider", down), \
             patch("src.ingestion.workers.tasks.invalidate_cache"):
            return await task(
                {"job_try": job_try}, document_id=str(doc.id), tenant_id=str(tenant_id)
            )

    for job_try in range(1, settings.ARQ_MAX_TRIES):
        with pytest.raises(Retry):
            await run(job_try)
        assert db_session.get(DocumentModel, doc.id).status != "failed"
    assert (await run(settings.ARQ_MAX_TRIES))["status"] == "failed"
    assert db_session.get(DocumentModel, doc.id).status == "failed"


@pytest.mark.asyncio
async def test_a_file_that_takes_too_long_to_read_fails(db_session, make_tenant, monkeypatch):
    monkeypatch.setattr("src.ingestion.workers.tasks._time_limit", lambda: asyncio.timeout(0.01))
    doc, tenant_id = _doc(db_session, make_tenant, DocumentStatus.PENDING)
    with patch(
        "src.ingestion.infrastructure.parsers.text.TextParser.parse",
        side_effect=lambda *_: time.sleep(0.2),
    ):
        result = await _run(db_session, doc, tenant_id, job_try=1)
    assert result["reason"] == "PARSER_ERROR"
    assert "too long" in db_session.get(DocumentModel, doc.id).last_error


@pytest.mark.asyncio
async def test_a_file_without_text_fails_with_a_reason(db_session, make_tenant):
    """A scanned PDF used to end as 'indexed' with nothing to find."""
    doc, tenant_id = _doc(db_session, make_tenant, DocumentStatus.PENDING)
    result = await _run(db_session, doc, tenant_id, job_try=1, data=b" \x00 \n ")
    assert result["reason"] == "PARSER_ERROR"
    row = db_session.get(DocumentModel, doc.id)
    assert row.status == "failed" and "OCR" in row.last_error


@pytest.mark.asyncio
async def test_text_that_utf8_cannot_hold_is_repaired(db_session, make_tenant):
    """A PDF's font table can yield half of a surrogate pair."""
    doc, tenant_id = _doc(db_session, make_tenant, DocumentStatus.PENDING)
    with patch(
        "src.ingestion.infrastructure.parsers.text.TextParser.parse",
        return_value=Mock(text="A \ud835 B \ud835\udc00", metadata={}),
    ):
        await _run(db_session, doc, tenant_id, job_try=1)
    chunk = db_session.query(DocumentChunkModel).filter_by(document_id=doc.id).one()
    assert chunk.content == "A \ufffd B \U0001d400"


@pytest.mark.asyncio
async def test_only_documents_whose_job_died_are_marked_failed(db_session, make_tenant):
    def started(status, hours_ago):
        doc, tenant_id = _doc(db_session, make_tenant, status)
        db_session.add(
            DocumentProcessingAttemptModel(
                document_id=doc.id,
                tenant_id=tenant_id,
                attempt_number=1,
                status="started",
                started_at=datetime.now(UTC) - timedelta(hours=hours_ago),
            )
        )
        db_session.commit()
        return doc.id

    dead = started(DocumentStatus.EMBEDDING, 3)
    running = started(DocumentStatus.EMBEDDING, 1)
    done = started(DocumentStatus.INDEXED, 3)
    with patch("src.ingestion.workers.tasks.get_db_session", return_value=db_session):
        assert await fail_stuck_documents({}) == 1
    statuses = {i: db_session.get(DocumentModel, i).status for i in (dead, running, done)}
    assert statuses == {dead: "failed", running: "embedding", done: "indexed"}


def _reprocess_service(session, queue) -> ReprocessDocumentService:
    repo = DocumentRepository(session)
    return ReprocessDocumentService(repo, DocumentStatusTransitionService(repo), queue, session)


class _AssertCommittedQueue:
    def __init__(self, session):
        self.session = session
        self.calls = 0

    async def enqueue(self, task_name, **kwargs):
        # The worker reads the status in another transaction: it must be committed.
        assert not self.session.in_transaction(), "enqueued before commit"
        self.calls += 1


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [DocumentStatus.FAILED, DocumentStatus.PENDING])
async def test_retry_commits_then_enqueues(db_session, make_tenant, status):
    doc, tenant_id = _doc(db_session, make_tenant, status)
    queue = _AssertCommittedQueue(db_session)
    service = _reprocess_service(db_session, queue)
    await service.execute_retry(doc.id, tenant_id=tenant_id)
    assert queue.calls == 1
    assert db_session.get(DocumentModel, doc.id).status == "pending"


@pytest.mark.asyncio
async def test_reprocess_commits_reset_and_version_bump(db_session, make_tenant):
    doc, tenant_id = _doc(db_session, make_tenant, DocumentStatus.INDEXED)
    queue = _AssertCommittedQueue(db_session)
    service = _reprocess_service(db_session, queue)
    await service.execute_reprocess(doc.id, tenant_id=tenant_id)
    row = db_session.get(DocumentModel, doc.id)
    assert (row.status, row.version, queue.calls) == ("pending", 2, 1)


@pytest.mark.asyncio
async def test_search_cache_key_follows_tenant_data_version():
    from src.retrieval.application.query.hybrid_search import HybridSearchService

    svc = HybridSearchService(
        query_embed_service=AsyncMock(), vector_repo=AsyncMock(), fts_repo=AsyncMock()
    )
    seen: list[str] = []

    async def _hit(key):
        seen.append(key)
        return []

    tenant = uuid.uuid4()
    module = "src.retrieval.application.query.hybrid_search"
    with patch(f"{module}.get_cache", _hit), \
         patch(f"{module}.get_search_version", new=AsyncMock(side_effect=[3, 4])):
        await svc.search(tenant, "q")
        await svc.search(tenant, "q")
    assert seen[0].startswith(f"search:{tenant}:v3:") and seen[1].startswith(f"search:{tenant}:v4:")
