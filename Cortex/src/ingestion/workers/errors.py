"""Errors of the ingestion worker.

``tasks._fail_or_retry`` fails the document at once on a ``PermanentWorkerError``.
Every other error is retried until the tries run out.
"""


class WorkerError(Exception):
    """``error_code`` is stored with the failed attempt."""

    error_code: str = "WORKER_ERROR"

    def __init__(self, message: str, *, original: Exception | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.original = original


class TransientWorkerError(WorkerError):
    """A retry may help: a lost connection or a timeout."""

    error_code: str = "TRANSIENT_ERROR"


class PermanentWorkerError(WorkerError):
    """A retry cannot help: a corrupt file or an unsupported type."""

    error_code: str = "PERMANENT_ERROR"


class StorageError(TransientWorkerError):
    """The file could not be downloaded."""

    error_code: str = "STORAGE_ERROR"


class ParserError(PermanentWorkerError):
    """The file could not be read, or it has no text."""

    error_code: str = "PARSER_ERROR"


class ChunkingError(PermanentWorkerError):
    error_code: str = "CHUNKING_ERROR"
