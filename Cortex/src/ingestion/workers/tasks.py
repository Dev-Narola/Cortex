"""Background tasks that turn a stored file into searchable chunks.

``ingest_document_task`` parses and chunks a document, then queues
``embed_chunks_task``. The tasks receive ids, never the file. Each can safely run
again: chunks are replaced as a whole, and embedding goes on where it stopped.

Arq retries a job only when it raises ``Retry``: see ``_fail_or_retry``.
"""

from __future__ import annotations

import asyncio
import logging
import random
import uuid
from datetime import UTC, datetime, timedelta

from arq import Retry

from src.core.cache import bump_search_version, invalidate_cache
from src.core.config import settings
from src.ingestion.application.chunking import ChunkingConfig, chunk_text
from src.ingestion.domain.entities import Chunk, DocumentStatus
from src.ingestion.infrastructure.status_events import publish_status
from src.ingestion.workers.dependencies import (
    ChunkRepository,
    DocumentRepository,
    ProcessingAttemptRepository,
    get_db_session,
    get_embedding_provider,
    get_storage,
    parser_registry,
)
from src.ingestion.workers.errors import (
    ChunkingError,
    ParserError,
    PermanentWorkerError,
    StorageError,
    TransientWorkerError,
    WorkerError,
)

logger = logging.getLogger(__name__)

# Also used by scripts/run_evals.py, so evals chunk exactly like production.
# The local embedding model reads at most 512 of its own tokens (ADR-0034).
DEFAULT_CHUNKING_CONFIG = ChunkingConfig(chunk_size=400, overlap=60)

_BACKOFF_BASE_SECONDS: float = 5.0
_BACKOFF_MAX_SECONDS: float = 300.0

# The local model needs about 0.2 s for a chunk, and a 10 MB text file has thousands.
EMBED_TIMEOUT_SECONDS = 900

# All tries of both jobs together take at most 80 minutes.
# shortcut: a document that waits longer than this in a full queue also fails, raise it then.
_STUCK_AFTER = timedelta(hours=2)


def _backoff_seconds(attempt: int) -> float:
    """Exponential backoff with jitter: base * 2^attempt ± 10%."""
    delay = min(_BACKOFF_BASE_SECONDS * 2.0**attempt, _BACKOFF_MAX_SECONDS)
    jitter = delay * 0.1 * random.uniform(-1, 1)
    return max(1.0, delay + jitter)


async def _status_changed(ten_id, doc_id, status: DocumentStatus) -> None:
    """Invalidate the cached status and push it to the tenant's live channel."""
    await invalidate_cache(f"doc_status:{doc_id}")
    try:
        await publish_status(ten_id, doc_id, status)
    except Exception as exc:  # noqa: BLE001 - live updates are best effort
        logger.warning("ingestion.status_publish_failed doc=%s error=%s", doc_id, exc)


def _time_limit(seconds: int = settings.ARQ_JOB_TIMEOUT_SECONDS) -> asyncio.Timeout:
    """End just before arq's own timeout, which would drop the job without a retry."""
    return asyncio.timeout(max(1, seconds - 15))


async def _enqueue_embedding(ctx: dict, *, document_id: str, tenant_id: str) -> None:
    if "redis" in ctx:
        await ctx["redis"].enqueue_job(
            "embed_chunks_task", document_id=document_id, tenant_id=tenant_id
        )


async def _fail_or_retry(
    exc: Exception,
    *,
    session,
    doc_id: uuid.UUID,
    ten_id: uuid.UUID,
    attempt_id: uuid.UUID | None,
    attempt_number: int,
) -> dict:
    """Record the failed attempt; raise ``Retry``, or mark the document failed."""
    session.rollback()
    code = exc.error_code if isinstance(exc, WorkerError) else "UNEXPECTED_ERROR"
    message = str(exc) or type(exc).__name__
    final = isinstance(exc, PermanentWorkerError) or attempt_number >= settings.ARQ_MAX_TRIES
    logger.log(
        logging.ERROR if final else logging.WARNING,
        "Document %s failed (attempt %d, %s): %s",
        doc_id,
        attempt_number,
        "giving up" if final else "will retry",
        message,
        exc_info=exc if not isinstance(exc, WorkerError) else None,
    )
    try:
        if attempt_id:
            ProcessingAttemptRepository(session).fail(
                attempt_id, error_code=code, error_message=message[:1024]
            )
        if final:
            _mark_failed_permanent(
                doc_repo=DocumentRepository(session),
                session=session,
                doc_id=doc_id,
                ten_id=ten_id,
                error_message=message,
            )
        session.commit()
    except Exception:
        # The database itself may be what failed; the retry below still happens.
        logger.exception("Could not record the failure of document %s", doc_id)
        session.rollback()
    if not final:
        raise Retry(defer=_backoff_seconds(attempt_number)) from exc
    await _status_changed(ten_id, doc_id, DocumentStatus.FAILED)
    return {"status": "failed", "reason": code, "message": message}


async def ingest_document_task(
    ctx: dict,
    *,
    document_id: str,
    tenant_id: str,
) -> dict:
    """Parse and chunk a stored document, then queue its embedding.

    Raises ``Retry`` after a temporary failure, while there are tries left.
    """
    doc_id = uuid.UUID(document_id)
    ten_id = uuid.UUID(tenant_id)
    attempt_number: int = ctx.get("job_try", 1)

    session = get_db_session()
    attempt_id: uuid.UUID | None = None

    try:
        doc_repo = DocumentRepository(session)
        chunk_repo = ChunkRepository(session)
        attempt_repo = ProcessingAttemptRepository(session)

        document = doc_repo.get_by_id(doc_id, tenant_id=ten_id)
        if document is None:
            logger.error("Document %s not found for tenant %s", doc_id, ten_id)
            return {"status": "not_found", "document_id": document_id}

        # A retry of this same job (job_try > 1: the worker died or timed
        # out mid-run) may resume a document it left in parsing/chunking;
        # arq never runs one job id twice at once. Chunks are replaced
        # wholesale, so resuming cannot duplicate them.
        resumable = {DocumentStatus.PENDING, DocumentStatus.FAILED}
        if attempt_number > 1:
            resumable |= {DocumentStatus.PARSING, DocumentStatus.CHUNKING}
            # The last try committed the chunks but died before queueing the next step.
            if document.status == DocumentStatus.EMBEDDING:
                await _enqueue_embedding(ctx, document_id=document_id, tenant_id=tenant_id)
                return {"status": "embedding", "document_id": document_id}
        if document.status not in resumable:
            logger.warning(
                "Document %s is already in status %s; skipping.",
                doc_id,
                document.status,
            )
            return {"status": "skipped", "reason": document.status.value}

        if not document.storage_uri:
            raise PermanentWorkerError("The file was never stored. Upload it again.")

        attempt_id = attempt_repo.start(
            doc_id, tenant_id=ten_id, attempt_number=attempt_number
        )
        session.commit()

        # One UPDATE claims the document, so two jobs cannot both process it.
        if not doc_repo.claim(
            doc_id, tenant_id=ten_id, from_statuses=resumable, to_status=DocumentStatus.PARSING
        ):
            session.rollback()
            return {"status": "skipped", "reason": "claimed_elsewhere"}
        session.commit()
        await _status_changed(ten_id, doc_id, DocumentStatus.PARSING)
        logger.info("Document %s → parsing (attempt %d)", doc_id, attempt_number)

        try:
            storage = get_storage()
            # Threads keep the event loop (other jobs, health record) running.
            file_bytes = await asyncio.to_thread(storage.download, document.storage_uri)
        except Exception as exc:
            raise StorageError(
                f"Failed to download {document.storage_uri!r}: {exc}", original=exc
            ) from exc

        try:
            parser = parser_registry.get(document.mime_type)
            async with _time_limit():
                parsed = await asyncio.to_thread(
                    parser.parse, doc_id, file_bytes, document.mime_type
                )
        except TimeoutError as exc:
            raise ParserError("Reading the file took too long.", original=exc) from exc
        except Exception as exc:
            raise ParserError(f"Could not read the file: {exc}", original=exc) from exc
        # Postgres refuses NUL, and half a surrogate pair from a PDF's font table.
        text = (
            parsed.text.replace("\x00", "")
            .encode("utf-16", "surrogatepass")
            .decode("utf-16", "replace")
        )
        if not text.strip():
            raise ParserError("No text found. A scanned or image-only file needs OCR first.")

        doc_repo.update_status(doc_id, tenant_id=ten_id, status=DocumentStatus.CHUNKING)
        session.commit()
        await _status_changed(ten_id, doc_id, DocumentStatus.CHUNKING)
        logger.info("Document %s → chunking", doc_id)

        try:
            async with _time_limit():
                raw_chunks = await asyncio.to_thread(
                    chunk_text,
                    text,
                    DEFAULT_CHUNKING_CONFIG,
                    {**parsed.metadata, "document_version": document.version},
                )
        except Exception as exc:
            raise ChunkingError(
                f"Failed to chunk document {doc_id}: {exc}", original=exc
            ) from exc

        now = datetime.now(UTC)
        domain_chunks = [
            Chunk(
                document_id=doc_id,
                tenant_id=ten_id,
                content=raw["content"],
                chunk_index=idx,
                token_count=raw["token_count"],
                metadata=raw["metadata"],
                created_at=now,
            )
            for idx, raw in enumerate(raw_chunks)
        ]

        inserted = chunk_repo.replace_all(
            domain_chunks, document_id=doc_id, tenant_id=ten_id
        )
        logger.info("Document %s: persisted %d chunks", doc_id, inserted)

        doc_repo.update_status(doc_id, tenant_id=ten_id, status=DocumentStatus.EMBEDDING)
        attempt_repo.succeed(attempt_id)
        session.commit()
        await _status_changed(ten_id, doc_id, DocumentStatus.EMBEDDING)
        logger.info("Document %s → embedding", doc_id)
        await _enqueue_embedding(ctx, document_id=document_id, tenant_id=tenant_id)

        return {
            "status": "embedding",
            "document_id": document_id,
            "chunk_count": inserted,
        }

    except Exception as exc:  # noqa: BLE001 - classified in one place
        return await _fail_or_retry(
            exc,
            session=session,
            doc_id=doc_id,
            ten_id=ten_id,
            attempt_id=attempt_id,
            attempt_number=attempt_number,
        )

    finally:
        session.close()


def _mark_failed_permanent(
    *,
    doc_repo: DocumentRepository,
    session,
    doc_id: uuid.UUID,
    ten_id: uuid.UUID,
    error_message: str,
) -> None:
    """Set the status to failed and store the error. The caller commits."""
    from sqlalchemy import update

    from src.ingestion.infrastructure.models import DocumentModel

    doc_repo.update_status(doc_id, tenant_id=ten_id, status=DocumentStatus.FAILED)

    session.execute(
        update(DocumentModel)
        .where(DocumentModel.id == doc_id)
        .where(DocumentModel.tenant_id == ten_id)
        .values(
            last_error=error_message[:1024],
            retry_count=DocumentModel.retry_count + 1,
        )
    )
    session.flush()


async def fail_stuck_documents(ctx: dict) -> int:
    """Cron: a job that was killed cannot report it, so its document would stay
    in progress for ever. Mark it failed, which offers Retry in the UI."""
    session = get_db_session()
    try:
        stuck = DocumentRepository(session).list_stuck(
            older_than=datetime.now(UTC) - _STUCK_AFTER
        )
        for document in stuck:
            _mark_failed_permanent(
                doc_repo=DocumentRepository(session),
                session=session,
                doc_id=document.id,
                ten_id=document.tenant_id,
                error_message="Processing stopped unexpectedly. Retry the document.",
            )
        session.commit()
        for document in stuck:
            logger.error("Document %s was stuck and is now failed", document.id)
            await _status_changed(document.tenant_id, document.id, DocumentStatus.FAILED)
        return len(stuck)
    finally:
        session.close()


async def embed_chunks_task(
    ctx: dict,
    *,
    document_id: str,
    tenant_id: str,
) -> dict:
    from src.embedding.domain.errors import PermanentEmbeddingError, TransientEmbeddingError
    from src.ingestion.application.embed_chunks import EmbedDocumentChunksService

    doc_id = uuid.UUID(document_id)
    ten_id = uuid.UUID(tenant_id)
    attempt_number: int = ctx.get("job_try", 1)

    session = get_db_session()
    attempt_id: uuid.UUID | None = None

    try:
        doc_repo = DocumentRepository(session)
        chunk_repo = ChunkRepository(session)
        attempt_repo = ProcessingAttemptRepository(session)

        document = doc_repo.get_by_id(doc_id, tenant_id=ten_id)
        if not document:
            return {"status": "not_found"}

        if document.status != DocumentStatus.EMBEDDING:
            logger.warning(
                "Document %s is already in status %s; skipping.",
                doc_id,
                document.status,
            )
            return {"status": "skipped", "reason": document.status.value}

        attempt_id = attempt_repo.start(
            doc_id, tenant_id=ten_id, attempt_number=attempt_number
        )
        session.commit()

        from src.observability.application.billable import recorder_for_session

        provider = get_embedding_provider()
        service = EmbedDocumentChunksService(
            provider, chunk_repo, billable=recorder_for_session(session)
        )

        try:
            async with _time_limit(EMBED_TIMEOUT_SECONDS):
                embedded_count = await service.embed_document(doc_id, tenant_id=ten_id)
        except (TransientEmbeddingError, TimeoutError) as exc:
            raise TransientWorkerError(
                str(exc) or "Embedding timed out.", original=exc
            ) from exc
        except PermanentEmbeddingError as exc:
            raise PermanentWorkerError(
                message=str(exc),
                original=exc
            ) from exc

        doc_repo.update_status(doc_id, tenant_id=ten_id, status=DocumentStatus.INDEXED)
        attempt_repo.succeed(attempt_id)
        session.commit()
        await _status_changed(ten_id, doc_id, DocumentStatus.INDEXED)
        await bump_search_version(ten_id)  # cached results now miss this document
        logger.info("Document %s → indexed ✓", doc_id)

        # Best effort: without its graph data the document is still searchable.
        if "redis" in ctx:
            try:
                await ctx["redis"].enqueue_job(
                    "graph_extraction_task", document_id=document_id, tenant_id=tenant_id
                )
            except Exception as exc:  # noqa: BLE001 - enqueue is best-effort
                logger.warning(
                    "graph_extraction.enqueue_failed",
                    extra={
                        "document_id": str(doc_id),
                        "tenant_id": str(ten_id),
                        "error": str(exc),
                    },
                )

        return {
            "status": "indexed",
            "document_id": document_id,
            "embedded_count": embedded_count
        }

    except Exception as exc:  # noqa: BLE001 - classified in one place
        return await _fail_or_retry(
            exc,
            session=session,
            doc_id=doc_id,
            ten_id=ten_id,
            attempt_id=attempt_id,
            attempt_number=attempt_number,
        )

    finally:
        session.close()
