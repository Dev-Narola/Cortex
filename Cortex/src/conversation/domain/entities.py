"""Conversations, their messages and the citations of an answer.

Plain Python: this module must not import FastAPI, SQLAlchemy or any other
infrastructure.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import Enum
from typing import ClassVar

from src.shared.exceptions import ValidationException


class MessageRole(str, Enum):
    USER = "user"
    ASSISTANT = "assistant"
    SYSTEM = "system"
    TOOL = "tool"  # not used: the messages table does not accept it


@dataclass(frozen=True)
class Citation:
    """One source of an answer, with all that the client needs to show it."""

    document_id: uuid.UUID
    chunk_id: uuid.UUID
    document_title: str
    chunk_index: int
    # Relevance score from search.
    score: float = 0.0
    # The start of the chunk's text, for the source card.
    excerpt: str | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.document_id, uuid.UUID):
            raise ValidationException(
                message="Citation document_id must be a UUID.",
                code=400,
                data={"field": "document_id"},
            )
        if not isinstance(self.chunk_id, uuid.UUID):
            raise ValidationException(
                message="Citation chunk_id must be a UUID.",
                code=400,
                data={"field": "chunk_id"},
            )
        if not isinstance(self.chunk_index, int) or self.chunk_index < 0:
            raise ValidationException(
                message="Citation chunk_index must be a non-negative integer.",
                code=400,
                data={"field": "chunk_index"},
            )
        if not self.document_title or not self.document_title.strip():
            raise ValidationException(
                message="Citation document_title must be a non-empty string.",
                code=400,
                data={"field": "document_title"},
            )

    def to_dict(self) -> dict:
        return {
            "document_id": str(self.document_id),
            "chunk_id": str(self.chunk_id),
            "document_title": self.document_title,
            "chunk_index": self.chunk_index,
            "score": self.score,
            "excerpt": self.excerpt,
        }


@dataclass(eq=False)
class Message:
    """One turn of a conversation.

    ``retrieved_chunk_ids`` are the chunks that an answer cites. The first one is the
    source of the marker [1], and so on.
    """

    conversation_id: uuid.UUID
    tenant_id: uuid.UUID
    role: MessageRole | str
    content: str
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    token_count: int = 0
    retrieved_chunk_ids: list[uuid.UUID] = field(default_factory=list)
    model_name: str | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    _CONTENT_MIN_LENGTH: ClassVar[int] = 1
    _CONTENT_MAX_LENGTH: ClassVar[int] = 64_000

    @classmethod
    def create(
        cls,
        *,
        conversation_id: uuid.UUID,
        tenant_id: uuid.UUID,
        role: MessageRole | str,
        content: str,
        token_count: int = 0,
        retrieved_chunk_ids: list[uuid.UUID] | None = None,
        model_name: str | None = None,
        id: uuid.UUID | None = None,
    ) -> Message:
        return cls(
            conversation_id=conversation_id,
            tenant_id=tenant_id,
            role=role,  # type: ignore[arg-type]
            content=content,
            token_count=token_count,
            retrieved_chunk_ids=list(retrieved_chunk_ids or []),
            model_name=model_name,
            id=id or uuid.uuid4(),
        )

    @classmethod
    def from_persistence(
        cls,
        *,
        id: uuid.UUID,
        conversation_id: uuid.UUID,
        tenant_id: uuid.UUID,
        role: MessageRole | str,
        content: str,
        token_count: int,
        retrieved_chunk_ids: list[uuid.UUID],
        model_name: str | None,
        created_at: datetime,
    ) -> Message:
        instance = object.__new__(cls)
        object.__setattr__(instance, "id", id)
        object.__setattr__(
            instance, "conversation_id", cls._validate_uuid(conversation_id, field="conversation_id")
        )
        object.__setattr__(
            instance, "tenant_id", cls._validate_uuid(tenant_id, field="tenant_id")
        )
        object.__setattr__(instance, "role", cls._validate_role(role))
        object.__setattr__(
            instance, "content", cls._validate_content(content)
        )
        object.__setattr__(
            instance,
            "token_count",
            cls._validate_non_negative_int(token_count, field="token_count"),
        )
        object.__setattr__(
            instance,
            "retrieved_chunk_ids",
            [cls._validate_uuid(cid, field="retrieved_chunk_id") for cid in retrieved_chunk_ids],
        )
        object.__setattr__(instance, "model_name", model_name)
        object.__setattr__(instance, "created_at", cls._validate_timestamp(created_at))
        return instance

    def __post_init__(self) -> None:
        object.__setattr__(
            self, "conversation_id",
            self._validate_uuid(self.conversation_id, field="conversation_id"),
        )
        object.__setattr__(
            self, "tenant_id", self._validate_uuid(self.tenant_id, field="tenant_id")
        )
        object.__setattr__(self, "role", self._validate_role(self.role))
        object.__setattr__(self, "content", self._validate_content(self.content))
        object.__setattr__(
            self, "token_count",
            self._validate_non_negative_int(self.token_count, field="token_count"),
        )
        object.__setattr__(
            self,
            "retrieved_chunk_ids",
            [self._validate_uuid(cid, field="retrieved_chunk_id") for cid in (self.retrieved_chunk_ids or [])],
        )
        object.__setattr__(self, "created_at", self._validate_timestamp(self.created_at))

    @staticmethod
    def _validate_uuid(value: uuid.UUID, *, field: str) -> uuid.UUID:
        if not isinstance(value, uuid.UUID):
            raise ValidationException(
                message=f"Message {field} must be a UUID.",
                code=400,
                data={"field": field},
            )
        return value

    @staticmethod
    def _validate_role(role: MessageRole | str) -> MessageRole:
        if isinstance(role, MessageRole):
            return role
        if isinstance(role, str):
            try:
                return MessageRole(role)
            except ValueError as exc:
                raise ValidationException(
                    message=(
                        f"Invalid message role '{role}'. Must be one of: "
                        f"{', '.join(r.value for r in MessageRole)}."
                    ),
                    code=400,
                    data={"field": "role", "value": role},
                ) from exc
        raise ValidationException(
            message="Message role must be a MessageRole enum value or a valid role string.",
            code=400,
            data={"field": "role"},
        )

    @staticmethod
    def _validate_content(content: str) -> str:
        if not isinstance(content, str):
            raise ValidationException(
                message="Message content must be a string.",
                code=400,
                data={"field": "content"},
            )
        if len(content) < Message._CONTENT_MIN_LENGTH:
            raise ValidationException(
                message="Message content cannot be empty.",
                code=400,
                data={"field": "content"},
            )
        if len(content) > Message._CONTENT_MAX_LENGTH:
            raise ValidationException(
                message=(
                    f"Message content cannot exceed "
                    f"{Message._CONTENT_MAX_LENGTH} characters."
                ),
                code=400,
                data={
                    "field": "content",
                    "max_length": Message._CONTENT_MAX_LENGTH,
                },
            )
        return content

    @staticmethod
    def _validate_non_negative_int(value: int, *, field: str) -> int:
        if not isinstance(value, int) or isinstance(value, bool) or value < 0:
            raise ValidationException(
                message=f"Message {field} must be a non-negative integer.",
                code=400,
                data={"field": field},
            )
        return value

    @staticmethod
    def _validate_timestamp(value: datetime) -> datetime:
        if not isinstance(value, datetime):
            raise ValidationException(
                message="Message created_at must be a datetime.",
                code=400,
                data={"field": "created_at"},
            )
        if value.tzinfo is None:
            raise ValidationException(
                message="Message created_at must be timezone-aware.",
                code=400,
                data={"field": "created_at"},
            )
        return value

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Message):
            return NotImplemented
        return self.id == other.id

    def __hash__(self) -> int:
        return hash(self.id)


@dataclass(eq=False)
class Conversation:
    """A chat thread of one user.

    ``summary`` stands for the old turns that no longer fit into a prompt.
    """

    tenant_id: uuid.UUID
    user_id: uuid.UUID
    title: str
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    summary: str | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    _TITLE_MAX_LENGTH: ClassVar[int] = 512
    _SUMMARY_MAX_LENGTH: ClassVar[int] = 2048

    @classmethod
    def create(
        cls,
        *,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        title: str,
        summary: str | None = None,
    ) -> Conversation:
        now = datetime.now(UTC)
        return cls(
            tenant_id=tenant_id,
            user_id=user_id,
            title=title,
            summary=summary,
            created_at=now,
            updated_at=now,
        )

    @classmethod
    def from_persistence(
        cls,
        *,
        id: uuid.UUID,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        title: str,
        summary: str | None,
        created_at: datetime,
        updated_at: datetime,
    ) -> Conversation:
        instance = object.__new__(cls)
        object.__setattr__(instance, "id", id)
        object.__setattr__(
            instance, "tenant_id", cls._validate_uuid(tenant_id, field="tenant_id")
        )
        object.__setattr__(
            instance, "user_id", cls._validate_uuid(user_id, field="user_id")
        )
        object.__setattr__(instance, "title", cls._validate_title(title))
        object.__setattr__(
            instance, "summary", cls._validate_summary(summary)
        )
        object.__setattr__(
            instance, "created_at", cls._validate_timestamp(created_at)
        )
        object.__setattr__(
            instance, "updated_at", cls._validate_timestamp(updated_at)
        )
        cls._validate_timestamp_order(created_at, updated_at)
        return instance

    def __post_init__(self) -> None:
        object.__setattr__(
            self, "tenant_id", self._validate_uuid(self.tenant_id, field="tenant_id")
        )
        object.__setattr__(
            self, "user_id", self._validate_uuid(self.user_id, field="user_id")
        )
        object.__setattr__(self, "title", self._validate_title(self.title))
        object.__setattr__(self, "summary", self._validate_summary(self.summary))
        object.__setattr__(
            self, "created_at", self._validate_timestamp(self.created_at)
        )
        object.__setattr__(
            self, "updated_at", self._validate_timestamp(self.updated_at)
        )
        self._validate_timestamp_order(self.created_at, self.updated_at)

    @staticmethod
    def _validate_uuid(value: uuid.UUID, *, field: str) -> uuid.UUID:
        if not isinstance(value, uuid.UUID):
            raise ValidationException(
                message=f"Conversation {field} must be a UUID.",
                code=400,
                data={"field": field},
            )
        return value

    @staticmethod
    def _validate_title(title: str) -> str:
        if not isinstance(title, str):
            raise ValidationException(
                message="Conversation title must be a string.",
                code=400,
                data={"field": "title"},
            )
        cleaned = title.strip()
        if not cleaned:
            raise ValidationException(
                message="Conversation title cannot be empty.",
                code=400,
                data={"field": "title"},
            )
        if len(cleaned) > Conversation._TITLE_MAX_LENGTH:
            raise ValidationException(
                message=(
                    f"Conversation title cannot exceed "
                    f"{Conversation._TITLE_MAX_LENGTH} characters."
                ),
                code=400,
                data={"field": "title", "max_length": Conversation._TITLE_MAX_LENGTH},
            )
        return cleaned

    @staticmethod
    def _validate_summary(summary: str | None) -> str | None:
        if summary is None:
            return None
        if not isinstance(summary, str):
            raise ValidationException(
                message="Conversation summary must be a string when present.",
                code=400,
                data={"field": "summary"},
            )
        cleaned = summary.strip()
        if not cleaned:
            return None
        if len(cleaned) > Conversation._SUMMARY_MAX_LENGTH:
            raise ValidationException(
                message=(
                    f"Conversation summary cannot exceed "
                    f"{Conversation._SUMMARY_MAX_LENGTH} characters."
                ),
                code=400,
                data={"field": "summary", "max_length": Conversation._SUMMARY_MAX_LENGTH},
            )
        return cleaned

    @staticmethod
    def _validate_timestamp(value: datetime) -> datetime:
        if not isinstance(value, datetime):
            raise ValidationException(
                message="Conversation timestamp must be a datetime.",
                code=400,
                data={"field": "created_at"},
            )
        if value.tzinfo is None:
            raise ValidationException(
                message="Conversation timestamp must be timezone-aware.",
                code=400,
                data={"field": "created_at"},
            )
        return value

    @staticmethod
    def _validate_timestamp_order(created_at: datetime, updated_at: datetime) -> None:
        if updated_at < created_at:
            raise ValidationException(
                message="updated_at cannot be earlier than created_at.",
                code=400,
                data={"field": "updated_at"},
            )

    def _touch(self) -> None:
        object.__setattr__(self, "updated_at", datetime.now(UTC))

    def rename(self, new_title: str) -> None:
        object.__setattr__(self, "title", self._validate_title(new_title))
        self._touch()

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Conversation):
            return NotImplemented
        return self.id == other.id

    def __hash__(self) -> int:
        return hash(self.id)


__all__ = ["Citation", "Conversation", "Message", "MessageRole"]
