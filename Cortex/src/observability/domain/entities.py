"""The audit event: who did what in a tenant, for later investigation.

Audit events are append-only: they are written once and never changed or deleted.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import Enum
from typing import Any, ClassVar


class AuditAction(str, Enum):
    """
    What can be recorded. The table's CHECK constraint must allow the same
    values, or the write fails.
    """

    DOCUMENT_CREATED = "document_created"
    DOCUMENT_ACCESSED = "document_accessed"
    DOCUMENT_DELETED = "document_deleted"
    DOCUMENT_INGESTION_STARTED = "document_ingestion_started"
    DOCUMENT_INGESTION_COMPLETED = "document_ingestion_completed"
    DOCUMENT_INGESTION_FAILED = "document_ingestion_failed"
    API_KEY_CREATED = "api_key_created"
    API_KEY_REVOKED = "api_key_revoked"
    TENANT_UPDATED = "tenant_updated"
    TENANT_CREATED = "tenant_created"
    USER_UPDATED = "user_updated"
    USER_INVITED = "user_invited"
    USER_REMOVED = "user_removed"
    ROLE_CHANGED = "role_changed"
    CONVERSATION_CREATED = "conversation_created"
    CONVERSATION_ACCESSED = "conversation_accessed"
    CONVERSATION_RENAMED = "conversation_renamed"
    CONVERSATION_DELETED = "conversation_deleted"
    LOGIN_SUCCESS = "login_success"
    LOGIN_FAILURE = "login_failure"
    LOGOUT = "logout"


# The table's CHECK constraint has the same list.
_ALLOWED_RESOURCE_TYPES: frozenset[str] = frozenset(
    {
        "document",
        "chunk",
        "api_key",
        "tenant",
        "user",
        "role",
        "conversation",
        "message",
        "session",
    }
)


@dataclass(eq=False)
class AuditEvent:
    """
    One recorded action. It always belongs to a tenant.

    Both ``actor_*`` fields are empty when the system acted, not a person.
    """

    tenant_id: uuid.UUID
    action: AuditAction | str
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    actor_user_id: uuid.UUID | None = None
    actor_api_key_id: uuid.UUID | None = None
    resource_type: str | None = None
    resource_id: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)
    ip_address: str | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    _METADATA_KEYS_MAX: ClassVar[int] = 64
    _METADATA_KEY_MAX_LEN: ClassVar[int] = 64
    _METADATA_VALUE_MAX_LEN: ClassVar[int] = 1024
    _IP_MAX_LEN: ClassVar[int] = 64

    def __post_init__(self) -> None:
        if not isinstance(self.tenant_id, uuid.UUID):
            raise ValueError("AuditEvent.tenant_id must be a UUID")
        if isinstance(self.action, str):
            try:
                self.action = AuditAction(self.action)
            except ValueError as exc:
                raise ValueError(
                    f"AuditEvent.action must be one of: "
                    f"{[a.value for a in AuditAction]}"
                ) from exc
        if self.resource_type is not None:
            if self.resource_type not in _ALLOWED_RESOURCE_TYPES:
                raise ValueError(
                    f"AuditEvent.resource_type must be one of: "
                    f"{sorted(_ALLOWED_RESOURCE_TYPES)}"
                )
        if not isinstance(self.metadata, dict):
            raise ValueError("AuditEvent.metadata must be a dict")
        # Limits, so one row cannot carry megabytes of metadata.
        if len(self.metadata) > self._METADATA_KEYS_MAX:
            raise ValueError(
                f"AuditEvent.metadata has too many keys "
                f"({len(self.metadata)} > {self._METADATA_KEYS_MAX})"
            )
        for k, v in self.metadata.items():
            if not isinstance(k, str) or len(k) > self._METADATA_KEY_MAX_LEN:
                raise ValueError(
                    f"AuditEvent.metadata key invalid: {k!r}"
                )
            if isinstance(v, str) and len(v) > self._METADATA_VALUE_MAX_LEN:
                raise ValueError(
                    f"AuditEvent.metadata[{k!r}] value too long "
                    f"({len(v)} > {self._METADATA_VALUE_MAX_LEN})"
                )
        if self.ip_address is not None and len(self.ip_address) > self._IP_MAX_LEN:
            raise ValueError(
                f"AuditEvent.ip_address too long ({len(self.ip_address)} > "
                f"{self._IP_MAX_LEN})"
            )


__all__ = [
    "AuditAction",
    "AuditEvent",
]
