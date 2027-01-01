"""Exceptions of the knowledge graph. ``code`` is the HTTP status."""

from __future__ import annotations

from src.shared.exceptions import BaseAppException


class GraphExtractionFailed(BaseAppException):
    """The model could not be reached, or its answer could not be read.

    The pipeline skips the chunk and goes on; after several failures in a row
    it gives up and the job is tried again later.
    """

    def __init__(
        self,
        message: str = "graph extraction failed",
        code: int = 500,
        data: dict | None = None,
    ) -> None:
        super().__init__(message, code, False, data=data)


__all__ = ["GraphExtractionFailed"]
