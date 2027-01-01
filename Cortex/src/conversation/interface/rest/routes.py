"""REST routes for conversations. The chat itself runs over the WebSocket.

A conversation belongs to one user. Everybody else gets 404, not 403, so its
existence stays secret.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from typing import Any

from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.conversation.domain.entities import Conversation, Message, MessageRole
from src.conversation.infrastructure.repositories import (
    ConversationMessageRepository,
    ConversationRepository,
)
from src.core.dependencies import get_current_user, get_db
from src.ingestion.infrastructure.models import DocumentChunkModel, DocumentModel
from src.observability.application.audit_service import record_audit
from src.observability.domain.entities import AuditAction
from src.shared.exceptions import NotFoundException

router = APIRouter(prefix="/conversations", tags=["conversations"])


class CitationSchema(BaseModel):
    document_id: uuid.UUID
    chunk_id: uuid.UUID
    document_title: str
    chunk_index: int
    score: float = 0.0
    excerpt: str | None = None


class MessageSchema(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    role: str
    content: str
    token_count: int
    retrieved_chunk_ids: list[uuid.UUID] = Field(default_factory=list)
    # The sources of `retrieved_chunk_ids`, in the same order. A chunk that no longer
    # exists is left out.
    citations: list[CitationSchema] = Field(default_factory=list)
    model_name: str | None = None
    created_at: str


class ConversationSchema(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID
    user_id: uuid.UUID
    title: str
    summary: str | None = None
    created_at: str
    updated_at: str


class ConversationWithMessagesSchema(ConversationSchema):
    messages: list[MessageSchema] = Field(default_factory=list)


class CreateConversationRequest(BaseModel):
    title: str = Field(min_length=1, max_length=512)


class ConversationListResponse(BaseModel):
    items: list[ConversationSchema]
    total: int
    limit: int
    offset: int


def _conv_to_schema(c: Conversation) -> ConversationSchema:
    return ConversationSchema(
        id=c.id,
        tenant_id=c.tenant_id,
        user_id=c.user_id,
        title=c.title,
        summary=c.summary,
        created_at=c.created_at.isoformat(),
        updated_at=c.updated_at.isoformat(),
    )


_EXCERPT_CHARS = 600


def _load_citations(
    db: Session, tenant_id: uuid.UUID, messages: Sequence[Message]
) -> dict[uuid.UUID, CitationSchema]:
    """Resolve every cited chunk of `messages` in one tenant-scoped query."""
    ids = {cid for m in messages for cid in m.retrieved_chunk_ids}
    if not ids:
        return {}
    rows = db.execute(
        select(
            DocumentChunkModel.id,
            DocumentChunkModel.document_id,
            DocumentChunkModel.chunk_index,
            DocumentChunkModel.content,
            DocumentModel.title,
        )
        .join(DocumentModel, DocumentModel.id == DocumentChunkModel.document_id)
        .where(DocumentChunkModel.id.in_(ids), DocumentChunkModel.tenant_id == tenant_id)
    ).all()
    return {
        r.id: CitationSchema(
            document_id=r.document_id,
            chunk_id=r.id,
            document_title=r.title,
            chunk_index=r.chunk_index,
            excerpt=r.content[:_EXCERPT_CHARS],
        )
        for r in rows
    }


def _msg_to_schema(
    m: Message, citations: dict[uuid.UUID, CitationSchema] | None = None
) -> MessageSchema:
    cites = citations or {}
    return MessageSchema(
        id=m.id,
        conversation_id=m.conversation_id,
        role=m.role.value if isinstance(m.role, MessageRole) else str(m.role),
        content=m.content,
        token_count=m.token_count,
        retrieved_chunk_ids=list(m.retrieved_chunk_ids),
        citations=[cites[c] for c in m.retrieved_chunk_ids if c in cites],
        model_name=m.model_name,
        created_at=m.created_at.isoformat(),
    )


@router.post(
    "",
    response_model=ConversationSchema,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new conversation",
)
def create_conversation(
    request: Request,
    payload: CreateConversationRequest,
    user_tenant: tuple[Any, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationSchema:
    """
    Start a conversation. Questions are then sent over the WebSocket
    `/ws/conversations/{conversation_id}`.
    """
    user, tenant = user_tenant
    repo = ConversationRepository(db)
    conversation = Conversation.create(
        tenant_id=tenant.id,
        user_id=user.id,
        title=payload.title,
    )
    persisted = repo.create(conversation)
    db.commit()
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.CONVERSATION_CREATED,
        actor_user_id=user.id,
        resource_type="conversation",
        resource_id=persisted.id,
        metadata={"title": persisted.title or ""},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return _conv_to_schema(persisted)


@router.get(
    "",
    response_model=ConversationListResponse,
    summary="List the current user's conversations in this tenant",
)
def list_conversations(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user_tenant: tuple[Any, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationListResponse:
    """List your own conversations, the most recently used first."""
    user, tenant = user_tenant
    repo = ConversationRepository(db)
    items = repo.list(
        tenant_id=tenant.id,
        user_id=user.id,
        limit=limit,
        offset=offset,
    )
    total = repo.count(tenant_id=tenant.id, user_id=user.id)
    return ConversationListResponse(
        items=[_conv_to_schema(c) for c in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{conversation_id}",
    response_model=ConversationWithMessagesSchema,
    summary="Fetch a conversation with its messages",
)
def get_conversation(
    request: Request,
    conversation_id: uuid.UUID,
    user_tenant: tuple[Any, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationWithMessagesSchema:
    user, tenant = user_tenant
    conv_repo = ConversationRepository(db)
    msg_repo = ConversationMessageRepository(db)
    conversation = conv_repo.get_by_id(conversation_id, tenant_id=tenant.id)
    if conversation is None or conversation.user_id != user.id:
        raise NotFoundException(
            message="Conversation not found.",
            code=404,
            data={"conversation_id": str(conversation_id)},
        )
    messages = msg_repo.list_for_conversation(
        conversation_id,
        tenant_id=tenant.id,
        limit=200,
    )
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.CONVERSATION_ACCESSED,
        actor_user_id=user.id,
        resource_type="conversation",
        resource_id=conversation_id,
        metadata={"message_count": len(messages)},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    citations = _load_citations(db, tenant.id, messages)
    return ConversationWithMessagesSchema(
        id=conversation.id,
        tenant_id=conversation.tenant_id,
        user_id=conversation.user_id,
        title=conversation.title,
        summary=conversation.summary,
        created_at=conversation.created_at.isoformat(),
        updated_at=conversation.updated_at.isoformat(),
        messages=[_msg_to_schema(m, citations) for m in messages],
    )


@router.get(
    "/{conversation_id}/messages",
    response_model=list[MessageSchema],
    summary="Fetch a conversation's messages",
)
def list_conversation_messages(
    conversation_id: uuid.UUID,
    limit: int = Query(200, ge=1, le=500),
    user_tenant: tuple[Any, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MessageSchema]:
    user, tenant = user_tenant
    conv_repo = ConversationRepository(db)
    msg_repo = ConversationMessageRepository(db)
    conversation = conv_repo.get_by_id(conversation_id, tenant_id=tenant.id)
    if conversation is None or conversation.user_id != user.id:
        raise NotFoundException(
            message="Conversation not found.",
            code=404,
            data={"conversation_id": str(conversation_id)},
        )
    messages = msg_repo.list_for_conversation(
        conversation_id,
        tenant_id=tenant.id,
        limit=limit,
    )
    citations = _load_citations(db, tenant.id, messages)
    return [_msg_to_schema(m, citations) for m in messages]


@router.delete(
    "/{conversation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a conversation (cascades to its messages)",
)
def delete_conversation(
    request: Request,
    conversation_id: uuid.UUID,
    user_tenant: tuple[Any, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    user, tenant = user_tenant
    repo = ConversationRepository(db)
    conversation = repo.get_by_id(conversation_id, tenant_id=tenant.id)
    if conversation is None or conversation.user_id != user.id:
        raise NotFoundException(
            message="Conversation not found.",
            code=404,
            data={"conversation_id": str(conversation_id)},
        )
    repo.delete(conversation_id, tenant_id=tenant.id)
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.CONVERSATION_DELETED,
        actor_user_id=user.id,
        resource_type="conversation",
        resource_id=conversation_id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return None


class UpdateConversationRequest(BaseModel):
    """Body for `PATCH /conversations/{conversation_id}`: only the title can change."""

    title: str = Field(min_length=1, max_length=512)


@router.patch(
    "/{conversation_id}",
    response_model=ConversationSchema,
    status_code=status.HTTP_200_OK,
    summary="Rename a conversation",
    responses={
        200: {"description": "Conversation renamed; updated record returned"},
        404: {"description": "Conversation not found in this tenant"},
        422: {"description": "Title is empty or too long"},
    },
)
def update_conversation(
    request: Request,
    conversation_id: uuid.UUID,
    payload: UpdateConversationRequest,
    user_tenant: tuple[Any, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationSchema:
    """Change the title of a conversation."""
    user, tenant = user_tenant
    repo = ConversationRepository(db)
    conversation = repo.get_by_id(conversation_id, tenant_id=tenant.id)
    if conversation is None or conversation.user_id != user.id:
        raise NotFoundException(
            message="Conversation not found.",
            code=404,
            data={"conversation_id": str(conversation_id)},
        )
    previous_title = conversation.title
    conversation.rename(payload.title)
    persisted = repo.update(conversation)
    db.commit()
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.CONVERSATION_RENAMED,
        actor_user_id=user.id,
        resource_type="conversation",
        resource_id=persisted.id,
        # The old title would otherwise be lost; the new one is in the table.
        metadata={"previous_title": previous_title},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return _conv_to_schema(persisted)


__all__ = ["router", "get_db"]
