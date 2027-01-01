"""Tables for conversations and their messages."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    text,
)
from sqlalchemy import Uuid as SAUuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.core.database import Base

# The CHECK constraint below refuses any other role.
_CONVERSATION_MESSAGE_ROLE_VALUES: tuple[str, ...] = (
    "user",
    "assistant",
    "system",
)


class ConversationModel(Base):
    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(512), nullable=False)
    summary: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    # created_at of the newest message in ``summary``. History is loaded from after
    # it, so no message is summarised twice or lost.
    summarized_through: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    messages: Mapped[list[ConversationMessageModel]] = relationship(
        "ConversationMessageModel",
        back_populates="conversation",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ConversationMessageModel.created_at",
    )

    __table_args__ = (
        # For the conversation list, the most recently updated first.
        Index(
            "ix_conversations_tenant_updated",
            "tenant_id",
            "updated_at",
        ),
        Index("ix_conversations_tenant_user", "tenant_id", "user_id"),
    )

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"ConversationModel(id={self.id!r}, tenant_id={self.tenant_id!r}, "
            f"user_id={self.user_id!r}, title={self.title!r})"
        )


class ConversationMessageModel(Base):
    __tablename__ = "conversation_messages"

    id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    content: Mapped[str] = mapped_column(String, nullable=False)
    token_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Chunk ids as strings. The first one is the source of the marker [1], and so on.
    retrieved_chunk_ids: Mapped[list[Any]] = mapped_column(
        JSONB().with_variant(JSON, "sqlite"),
        nullable=False,
        default=list,
        server_default=text("'[]'"),
    )
    # Null for a question.
    model_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Nothing sets this: costs are in the usage events.
    cost_usd: Mapped[float | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    conversation: Mapped[ConversationModel] = relationship(
        "ConversationModel", back_populates="messages"
    )

    __table_args__ = (
        # The history is read in this order for every question.
        Index(
            "ix_messages_conv_created",
            "conversation_id",
            "created_at",
        ),
        Index("ix_messages_tenant", "tenant_id"),
        CheckConstraint(
            f"role IN ({', '.join(repr(v) for v in _CONVERSATION_MESSAGE_ROLE_VALUES)})",
            name="ck_messages_role",
        ),
        CheckConstraint(
            "token_count >= 0",
            name="ck_messages_token_count_positive",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"ConversationMessageModel(id={self.id!r}, "
            f"conversation_id={self.conversation_id!r}, role={self.role!r})"
        )


__all__ = ["ConversationMessageModel", "ConversationModel"]
