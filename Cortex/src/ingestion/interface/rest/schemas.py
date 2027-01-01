import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from src.ingestion.domain.entities import DocumentStatus


class DocumentResponse(BaseModel):
    id: uuid.UUID
    title: str
    mime_type: str
    status: DocumentStatus
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UrlDocumentRequest(BaseModel):
    """Body for `POST /documents/url`."""

    url: str = Field(..., min_length=8, max_length=2048)
    title: str | None = Field(default=None, max_length=255)


class DocumentAcceptedResponse(BaseModel):
    """The document is stored and waits for processing."""

    id: uuid.UUID
    status: DocumentStatus
    message: str = "Document queued for processing"

    model_config = ConfigDict(from_attributes=True)


class DocumentStatusProgress(BaseModel):
    """The step that is running now."""

    stage: str


class DocumentStatusResponse(BaseModel):
    """The state of a document: pending → parsing → chunking → embedding → indexed,
    or failed."""

    document_id: uuid.UUID
    status: DocumentStatus
    retry_count: int = 0
    progress: DocumentStatusProgress | None = None
    error: str | None = None


class PaginatedDocumentResponse(BaseModel):
    items: list[DocumentResponse]
    total: int
    limit: int
    offset: int
