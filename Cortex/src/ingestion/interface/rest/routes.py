import asyncio
import uuid
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session

from src.core.cache import bump_search_version, invalidate_cache
from src.core.database import get_db
from src.ingestion.application.reprocess import ReprocessDocumentService
from src.ingestion.application.services import (
    CreateDocumentService,
    DeleteDocumentService,
    GetDocumentService,
    GetDocumentStatusService,
    ListDocumentsService,
    QueueClient,
)
from src.ingestion.application.status_transition import DocumentStatusTransitionService
from src.ingestion.domain.entities import DocumentStatus
from src.ingestion.infrastructure.queue import arq_queue, get_arq_queue
from src.ingestion.infrastructure.repositories import DocumentRepository
from src.ingestion.infrastructure.s3_storage import get_s3_storage
from src.ingestion.infrastructure.storage import ObjectStorage
from src.ingestion.interface.rest.auth import (
    DocumentWriteAuth,
    require_document_read,
    require_document_write,
)
from src.ingestion.interface.rest.schemas import (
    DocumentAcceptedResponse,
    DocumentResponse,
    DocumentStatusProgress,
    DocumentStatusResponse,
    PaginatedDocumentResponse,
    UrlDocumentRequest,
)
from src.observability.application.audit_service import record_audit
from src.observability.domain.entities import AuditAction

router = APIRouter(prefix="/documents", tags=["documents"])


def get_document_repository(db: Session = Depends(get_db)) -> DocumentRepository:
    return DocumentRepository(db)


def get_create_document_service(
    repo: DocumentRepository = Depends(get_document_repository),
    storage: ObjectStorage = Depends(get_s3_storage),
) -> CreateDocumentService:
    return CreateDocumentService(repo, storage, queue=arq_queue)


def get_list_documents_service(
    repo: DocumentRepository = Depends(get_document_repository),
) -> ListDocumentsService:
    return ListDocumentsService(repo)


def get_get_document_service(
    repo: DocumentRepository = Depends(get_document_repository),
) -> GetDocumentService:
    return GetDocumentService(repo)


def get_delete_document_service(
    repo: DocumentRepository = Depends(get_document_repository),
    storage: ObjectStorage = Depends(get_s3_storage),
) -> DeleteDocumentService:
    return DeleteDocumentService(repo, storage)


def get_document_status_service(
    repo: DocumentRepository = Depends(get_document_repository),
) -> GetDocumentStatusService:
    return GetDocumentStatusService(repo)


def get_reprocess_document_service(
    db: Session = Depends(get_db),
    repo: DocumentRepository = Depends(get_document_repository),
    queue: QueueClient = Depends(get_arq_queue),
) -> ReprocessDocumentService:
    return ReprocessDocumentService(
        repository=repo,
        transition_service=DocumentStatusTransitionService(repo),
        queue=queue,
        session=db,
    )


@router.post("", response_model=DocumentAcceptedResponse, status_code=status.HTTP_202_ACCEPTED)
async def create_document(
    request: Request,
    file: UploadFile,
    auth: Annotated[DocumentWriteAuth, Depends(require_document_write)],
    db: Session = Depends(get_db),
    service: CreateDocumentService = Depends(get_create_document_service),
):
    """
    Upload a PDF, DOCX, TXT or Markdown file.

    It is processed in the background: poll `/documents/{document_id}/status`.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is missing")

    document = await service.execute(
        tenant_id=auth.tenant_id,
        created_by=auth.created_by,
        filename=file.filename,
        mime_type=file.content_type or "application/octet-stream",
        file_obj=file.file,
    )
    record_audit(
        db,
        tenant_id=auth.tenant_id,
        action=AuditAction.DOCUMENT_CREATED,
        actor_user_id=auth.actor_user_id,
        actor_api_key_id=auth.api_key_id,
        resource_type="document",
        resource_id=document.id,
        metadata={
            "filename": file.filename,
            "mime_type": file.content_type or "application/octet-stream",
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return DocumentAcceptedResponse(
        id=document.id,
        status=document.status,
        message="Document queued for processing"
    )


@router.post(
    "/url", response_model=DocumentAcceptedResponse, status_code=status.HTTP_202_ACCEPTED
)
async def create_document_from_url(
    request: Request,
    body: UrlDocumentRequest,
    auth: Annotated[DocumentWriteAuth, Depends(require_document_write)],
    db: Session = Depends(get_db),
    service: CreateDocumentService = Depends(get_create_document_service),
):
    """
    Add a web page or a remote file (HTML, PDF, DOCX, TXT, Markdown).

    The server downloads it, within 10 seconds and the size limit of an upload.
    Private network addresses are refused. Processing then works as for an upload.
    """
    import io

    from src.ingestion.infrastructure.url_fetcher import fetch_url

    db.rollback()  # give the connection back while a slow site answers
    fetched = await fetch_url(body.url)
    document = await service.execute(
        tenant_id=auth.tenant_id,
        created_by=auth.created_by,
        filename=fetched.filename,
        mime_type=fetched.mime_type,
        file_obj=io.BytesIO(fetched.content),
        source_type="url",
        title=body.title or fetched.title,
    )
    record_audit(
        db,
        tenant_id=auth.tenant_id,
        action=AuditAction.DOCUMENT_CREATED,
        actor_user_id=auth.actor_user_id,
        actor_api_key_id=auth.api_key_id,
        resource_type="document",
        resource_id=document.id,
        metadata={"source_url": fetched.final_url[:512], "mime_type": fetched.mime_type},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return DocumentAcceptedResponse(
        id=document.id, status=document.status, message="Document queued for processing"
    )


@router.get("", response_model=PaginatedDocumentResponse)
def list_documents(
    auth: Annotated[DocumentWriteAuth, Depends(require_document_read)],
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    status_filter: DocumentStatus | None = Query(None, alias="status"),
    service: ListDocumentsService = Depends(get_list_documents_service),
):
    """
    List the tenant's documents, newest first. `status` filters both the page and
    `total`, so `?status=failed&limit=1` counts the failures.
    """
    documents, total = service.execute(
        tenant_id=auth.tenant_id, limit=limit, offset=offset, status=status_filter
    )
    return PaginatedDocumentResponse(
        items=documents,  # type: ignore
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document(
    request: Request,
    document_id: uuid.UUID,
    auth: Annotated[DocumentWriteAuth, Depends(require_document_read)],
    db: Session = Depends(get_db),
    service: GetDocumentService = Depends(get_get_document_service),
):
    """Get one document."""
    document = service.execute(tenant_id=auth.tenant_id, document_id=document_id)
    record_audit(
        db,
        tenant_id=auth.tenant_id,
        action=AuditAction.DOCUMENT_ACCESSED,
        actor_user_id=auth.actor_user_id,
        actor_api_key_id=auth.api_key_id,
        resource_type="document",
        resource_id=document_id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return document


@router.get("/{document_id}/status", response_model=DocumentStatusResponse)
async def get_document_status(
    document_id: uuid.UUID,
    auth: Annotated[DocumentWriteAuth, Depends(require_document_read)],
    service: GetDocumentStatusService = Depends(get_document_status_service),
):
    """
    Get the processing status of a document.

    After an upload, poll this until `status` is `indexed` or `failed`. A failed
    document has the reason in `error`.
    """
    current = await service.execute(tenant_id=auth.tenant_id, document_id=document_id)
    return DocumentStatusResponse(
        document_id=document_id,
        status=current["status"],
        retry_count=current["retry_count"],
        progress=DocumentStatusProgress(stage=current["status"])
        if current["status"] not in ("pending", "indexed", "failed")
        else None,
        error=current["last_error"] if current["status"] == "failed" else None,
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    request: Request,
    document_id: uuid.UUID,
    auth: Annotated[DocumentWriteAuth, Depends(require_document_write)],
    db: Session = Depends(get_db),
    service: DeleteDocumentService = Depends(get_delete_document_service),
):
    """Delete a document and its stored file."""
    await asyncio.to_thread(service.execute, tenant_id=auth.tenant_id, document_id=document_id)
    record_audit(
        db,
        tenant_id=auth.tenant_id,
        action=AuditAction.DOCUMENT_DELETED,
        actor_user_id=auth.actor_user_id,
        actor_api_key_id=auth.api_key_id,
        resource_type="document",
        resource_id=document_id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    # Cached search results may still contain the deleted chunks.
    await bump_search_version(auth.tenant_id)
    await invalidate_cache(f"doc_status:{document_id}")


@router.post("/{document_id}/retry", status_code=status.HTTP_202_ACCEPTED)
async def retry_document(
    document_id: uuid.UUID,
    auth: Annotated[DocumentWriteAuth, Depends(require_document_write)],
    service: ReprocessDocumentService = Depends(get_reprocess_document_service),
):
    """
    Process a failed document again. A document that is still pending is accepted
    too, in case its first job was lost.
    """
    await service.execute_retry(document_id, tenant_id=auth.tenant_id)
    return {"message": "Document queued for retry."}


@router.post("/{document_id}/reprocess", status_code=status.HTTP_202_ACCEPTED)
async def reprocess_document(
    document_id: uuid.UUID,
    auth: Annotated[DocumentWriteAuth, Depends(require_document_write)],
    service: ReprocessDocumentService = Depends(get_reprocess_document_service),
):
    """Process an indexed document again from its stored file. Its version goes up."""
    await service.execute_reprocess(document_id, tenant_id=auth.tenant_id)
    return {"message": "Document queued for reprocessing."}
