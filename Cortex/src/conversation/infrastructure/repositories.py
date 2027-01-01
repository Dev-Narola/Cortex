"""Maps conversations and messages to rows, always within one tenant.

The caller commits. The repositories are sync, so async code runs them in a thread.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.conversation.domain.entities import Conversation, Message, MessageRole
from src.conversation.infrastructure.models import (
    ConversationMessageModel,
    ConversationModel,
)
from src.shared.exceptions import NotFoundException


def _as_utc(value: datetime) -> datetime:
    """SQLite, used in tests, drops the time zone; the domain requires one."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _conversation_to_model(c: Conversation) -> ConversationModel:
    return ConversationModel(
        id=c.id,
        tenant_id=c.tenant_id,
        user_id=c.user_id,
        title=c.title,
        summary=c.summary,
        created_at=c.created_at,
        updated_at=c.updated_at,
    )


def _model_to_conversation(m: ConversationModel) -> Conversation:
    return Conversation.from_persistence(
        id=m.id,
        tenant_id=m.tenant_id,
        user_id=m.user_id,
        title=m.title,
        summary=m.summary,
        created_at=_as_utc(m.created_at),
        updated_at=_as_utc(m.updated_at),
    )


def _message_to_model(msg: Message) -> ConversationMessageModel:
    return ConversationMessageModel(
        id=msg.id,
        conversation_id=msg.conversation_id,
        tenant_id=msg.tenant_id,
        role=msg.role.value if isinstance(msg.role, MessageRole) else str(msg.role),
        content=msg.content,
        token_count=msg.token_count,
        retrieved_chunk_ids=[str(c) for c in msg.retrieved_chunk_ids],
        model_name=msg.model_name,
        created_at=msg.created_at,
    )


def _model_to_message(m: ConversationMessageModel) -> Message:
    chunk_ids: list[uuid.UUID] = []
    for cid in m.retrieved_chunk_ids or []:
        try:
            chunk_ids.append(uuid.UUID(str(cid)))
        except (ValueError, TypeError):
            # One bad id must not make the whole conversation unreadable.
            continue
    return Message.from_persistence(
        id=m.id,
        conversation_id=m.conversation_id,
        tenant_id=m.tenant_id,
        role=MessageRole(m.role),
        content=m.content,
        token_count=m.token_count,
        retrieved_chunk_ids=chunk_ids,
        model_name=m.model_name,
        created_at=_as_utc(m.created_at),
    )


class ConversationRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, conversation: Conversation) -> Conversation:
        model = _conversation_to_model(conversation)
        self._session.add(model)
        self._session.flush()
        return _model_to_conversation(model)

    def update(
        self,
        conversation: Conversation,
    ) -> Conversation:
        """Raises if the conversation belongs to another tenant than the stored row."""
        model = self._session.get(ConversationModel, conversation.id)
        if model is None:
            raise NotFoundException(
                message=f"Conversation {conversation.id} does not exist.",
                code=404,
                data={"conversation_id": str(conversation.id)},
            )
        if model.tenant_id != conversation.tenant_id:
            raise NotFoundException(
                message="Conversation not found in this tenant.",
                code=404,
                data={"conversation_id": str(conversation.id)},
            )
        model.title = conversation.title
        model.summary = conversation.summary
        model.updated_at = conversation.updated_at
        self._session.flush()
        return _model_to_conversation(model)

    def delete(self, conversation_id: uuid.UUID, *, tenant_id: uuid.UUID) -> bool:
        model = self._session.get(ConversationModel, conversation_id)
        if model is None or model.tenant_id != tenant_id:
            return False
        self._session.delete(model)
        self._session.flush()
        return True

    def get_by_id(
        self,
        conversation_id: uuid.UUID,
        *,
        tenant_id: uuid.UUID,
    ) -> Conversation | None:
        model = self._session.get(ConversationModel, conversation_id)
        if model is None or model.tenant_id != tenant_id:
            return None
        return _model_to_conversation(model)

    def list(
        self,
        tenant_id: uuid.UUID,
        *,
        user_id: uuid.UUID | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Sequence[Conversation]:
        """The most recently updated first. Without ``user_id``, those of all users."""
        stmt = (
            select(ConversationModel)
            .where(ConversationModel.tenant_id == tenant_id)
            .order_by(ConversationModel.updated_at.desc())
            .limit(limit)
            .offset(offset)
        )
        if user_id is not None:
            stmt = stmt.where(ConversationModel.user_id == user_id)
        models = self._session.execute(stmt).scalars().all()
        return [_model_to_conversation(m) for m in models]

    def get_summary_state(
        self, conversation_id: uuid.UUID, *, tenant_id: uuid.UUID
    ) -> tuple[str | None, datetime | None]:
        """Return ``(summary, summarized_through)``, or two ``None`` if not found."""
        model = self._session.get(ConversationModel, conversation_id)
        if model is None or model.tenant_id != tenant_id:
            return None, None
        through = model.summarized_through
        return model.summary, _as_utc(through) if through else None

    def save_summary(
        self,
        conversation_id: uuid.UUID,
        *,
        tenant_id: uuid.UUID,
        summary: str,
        summarized_through: datetime,
    ) -> None:
        model = self._session.get(ConversationModel, conversation_id)
        if model is None or model.tenant_id != tenant_id:
            return
        # The column holds 2048 characters. The model is asked to stay below that.
        model.summary = summary[:2048]
        model.summarized_through = summarized_through
        self._session.flush()

    def count(self, tenant_id: uuid.UUID, *, user_id: uuid.UUID | None = None) -> int:
        stmt = select(func.count()).select_from(ConversationModel).where(
            ConversationModel.tenant_id == tenant_id
        )
        if user_id is not None:
            stmt = stmt.where(ConversationModel.user_id == user_id)
        return int(self._session.execute(stmt).scalar_one())


class ConversationMessageRepository:
    """Messages are only added, never changed."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def append(self, message: Message) -> Message:
        """Add a message and move its conversation to the top of the list."""
        # The foreign key would accept a conversation of another tenant.
        conversation = self._session.get(ConversationModel, message.conversation_id)
        if conversation is None or conversation.tenant_id != message.tenant_id:
            raise NotFoundException(
                message=(
                    f"Conversation {message.conversation_id} not found in this "
                    f"tenant; cannot append message."
                ),
                code=404,
                data={"conversation_id": str(message.conversation_id)},
            )
        model = _message_to_model(message)
        self._session.add(model)
        self._session.flush()
        # The conversation list is sorted by this.
        conversation.updated_at = datetime.now(UTC)
        self._session.flush()
        return _model_to_message(model)

    def list_for_conversation(
        self,
        conversation_id: uuid.UUID,
        *,
        tenant_id: uuid.UUID,
        limit: int = 200,
        after: datetime | None = None,
    ) -> Sequence[Message]:
        """Return the newest ``limit`` messages, oldest first.

        ``after`` leaves out the messages that the summary already covers.
        """
        stmt = (
            select(ConversationMessageModel)
            .where(ConversationMessageModel.conversation_id == conversation_id)
            .where(ConversationMessageModel.tenant_id == tenant_id)
            .order_by(ConversationMessageModel.created_at.desc())
            .limit(limit)
        )
        if after is not None:
            stmt = stmt.where(ConversationMessageModel.created_at > after)
        models = list(self._session.execute(stmt).scalars().all())
        models.reverse()
        return [_model_to_message(m) for m in models]


__all__ = [
    "ConversationMessageRepository",
    "ConversationRepository",
    "_conversation_to_model",
    "_message_to_model",
    "_model_to_conversation",
    "_model_to_message",
]
