"""Documents, their chunks and their life cycle.

Plain Python: this module must not import FastAPI, SQLAlchemy, boto3 or any
other infrastructure.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import Enum
from typing import ClassVar

from src.ingestion.domain.exceptions import (
    InvalidDocumentFieldException,
)
from src.shared.exceptions import ValidationException


class SourceType(str, Enum):
    """How a document entered the system."""

    UPLOAD = "upload"
    URL = "url"
    API = "api"


class DocumentStatus(str, Enum):
    """pending → parsing → chunking → embedding → indexed.

    A document can fail at every step, and a failed one can be retried.
    """

    PENDING = "pending"
    PARSING = "parsing"
    CHUNKING = "chunking"
    EMBEDDING = "embedding"
    INDEXED = "indexed"
    FAILED = "failed"


# Each of these has a parser in ``infrastructure/parser_registry.py``.
_ALLOWED_MIME_TYPES: frozenset[str] = frozenset(
    {
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",  # .docx
        "text/plain",
        "text/markdown",
    }
)

# s3://<bucket>/<key>. Only the shape is checked, not that the bucket exists. The
# key has only URL-safe characters, so a URI is safe in headers and log lines.
_S3_URI_PATTERN = (
    r"^s3://[a-z0-9][a-z0-9.\-]{1,62}"  # bucket: 2-63 lowercase chars
    r"/[A-Za-z0-9][A-Za-z0-9._/\-]{0,1020}$"  # key: 1+ URL-safe chars
)
import re  # noqa: E402  - placed after the constants that use it for clarity

_S3_URI_RE = re.compile(_S3_URI_PATTERN)


@dataclass(eq=False)
class Document:
    """A tenant's file: its description and its status.

    The bytes are in object storage and ``storage_uri`` points to them. All fields
    are checked when the object is made. The worker, retry and reprocess change the
    status through the repository.
    """

    tenant_id: uuid.UUID
    source_type: SourceType | str
    title: str
    mime_type: str
    created_by: uuid.UUID
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    storage_uri: str | None = None
    status: DocumentStatus = DocumentStatus.PENDING
    version: int = 1
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    retry_count: int = 0
    last_error: str | None = None

    _TITLE_MAX_LENGTH: ClassVar[int] = 512
    _MIME_TYPE_MAX_LENGTH: ClassVar[int] = 255
    _STORAGE_URI_MAX_LENGTH: ClassVar[int] = 1024

    @classmethod
    def create(
        cls,
        *,
        tenant_id: uuid.UUID,
        source_type: SourceType | str,
        title: str,
        mime_type: str,
        created_by: uuid.UUID,
        storage_uri: str | None = None,
        status: DocumentStatus | str = DocumentStatus.PENDING,
        version: int = 1,
    ) -> Document:
        """``storage_uri`` may stay empty until the file is uploaded."""
        return cls(
            tenant_id=tenant_id,
            source_type=source_type,  # type: ignore[arg-type]
            title=title,
            storage_uri=storage_uri,
            mime_type=mime_type,
            status=status,  # type: ignore[arg-type]
            version=version,
            created_by=created_by,
        )

    @classmethod
    def from_persistence(
        cls,
        *,
        id: uuid.UUID,
        tenant_id: uuid.UUID,
        source_type: SourceType | str,
        title: str,
        storage_uri: str | None,
        mime_type: str,
        status: DocumentStatus | str,
        version: int,
        created_by: uuid.UUID,
        created_at: datetime,
        retry_count: int = 0,
        last_error: str | None = None,
    ) -> Document:
        """Rebuild a document from a stored row, with the same checks as a new one."""
        instance = object.__new__(cls)
        object.__setattr__(instance, "id", id)
        object.__setattr__(instance, "tenant_id", tenant_id)
        object.__setattr__(instance, "source_type", cls._validate_source_type(source_type))
        object.__setattr__(instance, "title", cls._validate_title(title))
        object.__setattr__(
            instance,
            "storage_uri",
            cls._validate_storage_uri(storage_uri, allow_empty=True),
        )
        object.__setattr__(instance, "mime_type", cls._validate_mime_type(mime_type))
        object.__setattr__(instance, "status", cls._validate_status(status))
        object.__setattr__(instance, "version", cls._validate_version(version))
        object.__setattr__(
            instance, "created_by", cls._validate_user_id(created_by, field="created_by")
        )
        object.__setattr__(instance, "created_at", cls._validate_timestamp(created_at))
        object.__setattr__(instance, "retry_count", retry_count)
        object.__setattr__(instance, "last_error", last_error)
        return instance

    def __post_init__(self) -> None:
        object.__setattr__(self, "tenant_id", self._validate_tenant_id(self.tenant_id))
        object.__setattr__(self, "source_type", self._validate_source_type(self.source_type))
        object.__setattr__(self, "title", self._validate_title(self.title))
        object.__setattr__(
            self,
            "storage_uri",
            self._validate_storage_uri(self.storage_uri, allow_empty=True),
        )
        object.__setattr__(self, "mime_type", self._validate_mime_type(self.mime_type))
        object.__setattr__(self, "status", self._validate_status(self.status))
        object.__setattr__(self, "version", self._validate_version(self.version))
        object.__setattr__(
            self, "created_by", self._validate_user_id(self.created_by, field="created_by")
        )
        object.__setattr__(self, "created_at", self._validate_timestamp(self.created_at))

    @staticmethod
    def _validate_tenant_id(tenant_id: uuid.UUID) -> uuid.UUID:
        if not isinstance(tenant_id, uuid.UUID):
            raise ValidationException(
                message="Document tenant_id must be a UUID.",
                code=400,
                data={"field": "tenant_id"},
            )
        return tenant_id

    @staticmethod
    def _validate_user_id(user_id: uuid.UUID, *, field: str) -> uuid.UUID:
        if not isinstance(user_id, uuid.UUID):
            raise ValidationException(
                message=f"Document {field} must be a UUID.",
                code=400,
                data={"field": field},
            )
        return user_id

    @staticmethod
    def _validate_title(title: str) -> str:
        if not isinstance(title, str):
            raise ValidationException(
                message="Document title must be a string.",
                code=400,
                data={"field": "title"},
            )
        cleaned = title.strip()
        if not cleaned:
            raise ValidationException(
                message="Document title cannot be empty.",
                code=400,
                data={"field": "title"},
            )
        if len(cleaned) > Document._TITLE_MAX_LENGTH:
            raise ValidationException(
                message=(f"Document title cannot exceed {Document._TITLE_MAX_LENGTH} characters."),
                code=400,
                data={
                    "field": "title",
                    "max_length": Document._TITLE_MAX_LENGTH,
                },
            )
        return cleaned

    @staticmethod
    def _validate_mime_type(mime_type: str) -> str:
        if not isinstance(mime_type, str) or not mime_type.strip():
            # The same exception as for an unsupported type, so that callers handle
            # one kind of error.
            raise InvalidDocumentFieldException(
                message="Document mime_type is required.",
                field="mime_type",
                value=mime_type,
            )
        cleaned = mime_type.strip().lower()
        if len(cleaned) > Document._MIME_TYPE_MAX_LENGTH:
            raise InvalidDocumentFieldException(
                message=(
                    f"Document mime_type cannot exceed {Document._MIME_TYPE_MAX_LENGTH} characters."
                ),
                field="mime_type",
                value=cleaned,
            )
        if cleaned not in _ALLOWED_MIME_TYPES:
            raise InvalidDocumentFieldException(
                message=(
                    f"Unsupported mime_type '{cleaned}'. V1 supports: "
                    f"{', '.join(sorted(_ALLOWED_MIME_TYPES))}."
                ),
                field="mime_type",
                value=cleaned,
            )
        return cleaned

    @staticmethod
    def _validate_storage_uri(storage_uri: str | None, *, allow_empty: bool) -> str | None:
        if storage_uri is None:
            return None
        if not isinstance(storage_uri, str):
            raise ValidationException(
                message="Document storage_uri must be a string when present.",
                code=400,
                data={"field": "storage_uri"},
            )
        cleaned = storage_uri.strip()
        if not cleaned:
            if allow_empty:
                return None
            raise ValidationException(
                message="Document storage_uri cannot be empty.",
                code=400,
                data={"field": "storage_uri"},
            )
        if len(cleaned) > Document._STORAGE_URI_MAX_LENGTH:
            raise InvalidDocumentFieldException(
                message=(
                    f"Document storage_uri cannot exceed "
                    f"{Document._STORAGE_URI_MAX_LENGTH} characters."
                ),
                field="storage_uri",
                value=cleaned,
            )
        if not _S3_URI_RE.match(cleaned):
            raise InvalidDocumentFieldException(
                message=("Document storage_uri must be a valid s3:// URI (s3://<bucket>/<key>)."),
                field="storage_uri",
                value=cleaned,
            )
        return cleaned

    @staticmethod
    def _validate_source_type(source_type: SourceType | str) -> SourceType:
        if isinstance(source_type, SourceType):
            return source_type
        if isinstance(source_type, str):
            try:
                return SourceType(source_type)
            except ValueError as exc:
                raise ValidationException(
                    message=(
                        f"Invalid source_type '{source_type}'. Must be one of: "
                        f"{', '.join(s.value for s in SourceType)}."
                    ),
                    code=400,
                    data={"field": "source_type", "value": source_type},
                ) from exc
        raise ValidationException(
            message=("source_type must be a SourceType enum value or a valid source_type string."),
            code=400,
            data={"field": "source_type"},
        )

    @staticmethod
    def _validate_status(status: DocumentStatus | str) -> DocumentStatus:
        if isinstance(status, DocumentStatus):
            return status
        if isinstance(status, str):
            try:
                return DocumentStatus(status)
            except ValueError as exc:
                raise ValidationException(
                    message=(
                        f"Invalid status '{status}'. Must be one of: "
                        f"{', '.join(s.value for s in DocumentStatus)}."
                    ),
                    code=400,
                    data={"field": "status", "value": status},
                ) from exc
        raise ValidationException(
            message=("status must be a DocumentStatus enum value or a valid status string."),
            code=400,
            data={"field": "status"},
        )

    @staticmethod
    def _validate_version(version: int) -> int:
        if not isinstance(version, int) or isinstance(version, bool):
            raise ValidationException(
                message="Document version must be an integer.",
                code=400,
                data={"field": "version"},
            )
        if version < 1:
            raise ValidationException(
                message="Document version must be >= 1.",
                code=400,
                data={"field": "version", "min": 1},
            )
        return version

    @staticmethod
    def _validate_timestamp(value: datetime) -> datetime:
        if not isinstance(value, datetime):
            raise ValidationException(
                message="Document created_at must be a datetime.",
                code=400,
                data={"field": "created_at"},
            )
        if value.tzinfo is None:
            raise ValidationException(
                message="Document created_at must be timezone-aware.",
                code=400,
                data={"field": "created_at"},
            )
        return value

    def set_storage_uri(self, storage_uri: str) -> None:
        """Point the document at its stored file. The version does not change."""
        object.__setattr__(
            self,
            "storage_uri",
            self._validate_storage_uri(storage_uri, allow_empty=False),
        )

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Document):
            return NotImplemented
        return self.id == other.id

    def __hash__(self) -> int:
        return hash(self.id)

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"Document(id={self.id!r}, tenant_id={self.tenant_id!r}, "
            f"title={self.title!r}, status={self.status!r}, "
            f"version={self.version!r})"
        )


@dataclass(eq=False)
class Chunk:
    """A piece of a document's text, and the unit that search returns."""

    document_id: uuid.UUID
    tenant_id: uuid.UUID
    content: str
    chunk_index: int
    token_count: int
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    metadata: dict = field(default_factory=dict)
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    def __post_init__(self) -> None:
        object.__setattr__(self, "document_id", self._validate_uuid(self.document_id, field="document_id"))
        object.__setattr__(self, "tenant_id", self._validate_uuid(self.tenant_id, field="tenant_id"))
        object.__setattr__(self, "content", self._validate_content(self.content))
        object.__setattr__(self, "chunk_index", self._validate_non_negative_int(self.chunk_index, field="chunk_index"))
        object.__setattr__(self, "token_count", self._validate_non_negative_int(self.token_count, field="token_count"))
        object.__setattr__(self, "metadata", self._validate_metadata(self.metadata))
        object.__setattr__(self, "created_at", self._validate_timestamp(self.created_at))

    @staticmethod
    def _validate_uuid(val: uuid.UUID, *, field: str) -> uuid.UUID:
        if not isinstance(val, uuid.UUID):
            raise ValidationException(
                message=f"Chunk {field} must be a UUID.",
                code=400,
                data={"field": field},
            )
        return val

    @staticmethod
    def _validate_content(content: str) -> str:
        if not isinstance(content, str):
            raise ValidationException(
                message="Chunk content must be a string.",
                code=400,
                data={"field": "content"},
            )
        cleaned = content.strip()
        if not cleaned:
            raise ValidationException(
                message="Chunk content cannot be empty.",
                code=400,
                data={"field": "content"},
            )
        return cleaned

    @staticmethod
    def _validate_non_negative_int(val: int, *, field: str) -> int:
        if not isinstance(val, int) or isinstance(val, bool):
            raise ValidationException(
                message=f"Chunk {field} must be an integer.",
                code=400,
                data={"field": field},
            )
        if val < 0:
            raise ValidationException(
                message=f"Chunk {field} must be >= 0.",
                code=400,
                data={"field": field},
            )
        return val

    @staticmethod
    def _validate_metadata(metadata: dict) -> dict:
        if not isinstance(metadata, dict):
            raise ValidationException(
                message="Chunk metadata must be a dictionary.",
                code=400,
                data={"field": "metadata"},
            )
        return metadata

    @staticmethod
    def _validate_timestamp(ts: datetime) -> datetime:
        if not isinstance(ts, datetime):
            raise ValidationException(
                message="Chunk timestamp must be a datetime.",
                code=400,
                data={"field": "created_at"},
            )
        if ts.tzinfo is None:
            raise ValidationException(
                message="Chunk timestamp must be timezone-aware.",
                code=400,
                data={"field": "created_at"},
            )
        return ts

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Chunk):
            return NotImplemented
        return self.id == other.id

    def __hash__(self) -> int:
        return hash(self.id)


@dataclass
class ParsedDocument:
    """The text and metadata that a parser hands to the chunker."""
    document_id: uuid.UUID
    text: str
    metadata: dict = field(default_factory=dict)


__all__ = [
    "Chunk",
    "Document",
    "DocumentStatus",
    "ParsedDocument",
    "SourceType",
]
