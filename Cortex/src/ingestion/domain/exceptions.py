"""Errors about documents. Each also carries an HTTP status.

Other invalid values (an empty title, a bad UUID) raise the shared
``ValidationException``.
"""

from __future__ import annotations

from src.shared.exceptions import (
    BaseAppException,
    ValidationException,
)


class IngestionDomainException(BaseAppException):
    """Base of the errors below, to catch all of them at once."""


class InvalidDocumentFieldException(ValidationException, IngestionDomainException):
    """A document field has a value that ingestion does not support (400)."""

    def __init__(
        self,
        message: str,
        *,
        field: str | None = None,
        value: object = None,
    ) -> None:
        data: dict | None = None
        if field is not None:
            data = {"field": field}
            if value is not None:
                data["value"] = value
        super().__init__(message=message, code=400, data=data)


__all__ = [
    "IngestionDomainException",
    "InvalidDocumentFieldException",
]
