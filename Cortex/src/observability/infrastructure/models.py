"""Table of the audit log.

It is append-only: a database trigger rejects UPDATE, DELETE and TRUNCATE.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Index,
    String,
)
from sqlalchemy import Uuid as SAUuid
from sqlalchemy import (
    types as sa_types,
)
from sqlalchemy.orm import Mapped, mapped_column

from src.core.database import Base

# JSON and not JSONB, so the table also works on SQLite.
JSONType = sa_types.JSON


# For the CHECK constraint below; a new action also needs a migration.
_ALLOWED_ACTIONS: tuple[str, ...] = (
    "document_created",
    "document_accessed",
    "document_deleted",
    "document_ingestion_started",
    "document_ingestion_completed",
    "document_ingestion_failed",
    "api_key_created",
    "api_key_revoked",
    "tenant_created",
    "tenant_updated",
    "user_invited",
    "user_updated",
    "user_removed",
    "role_changed",
    "conversation_created",
    "conversation_accessed",
    "conversation_deleted",
    "conversation_renamed",
    "login_success",
    "login_failure",
    "logout",
)

_ALLOWED_RESOURCE_TYPES: tuple[str, ...] = (
    "document",
    "chunk",
    "api_key",
    "tenant",
    "user",
    "role",
    "conversation",
    "message",
    "session",
)


class AuditLogModel(Base):
    """One recorded action in a tenant."""

    __tablename__ = "audit_log"

    id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), nullable=False
    )
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        SAUuid(as_uuid=True), nullable=True
    )
    actor_api_key_id: Mapped[uuid.UUID | None] = mapped_column(
        SAUuid(as_uuid=True), nullable=True
    )
    resource_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    resource_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSONType, nullable=False, default=dict
    )
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        # A tenant's events, newest first.
        Index(
            "ix_audit_log_tenant_created",
            "tenant_id",
            "created_at",
        ),
        # The same for one action.
        Index(
            "ix_audit_log_tenant_action_created",
            "tenant_id",
            "action",
            "created_at",
        ),
        # The same for one user.
        Index(
            "ix_audit_log_tenant_actor_created",
            "tenant_id",
            "actor_user_id",
            "created_at",
        ),
        CheckConstraint(
            f"action IN ({', '.join(repr(a) for a in _ALLOWED_ACTIONS)})",
            name="ck_audit_log_action",
        ),
        CheckConstraint(
            "resource_type IS NULL OR "
            f"resource_type IN ({', '.join(repr(r) for r in _ALLOWED_RESOURCE_TYPES)})",
            name="ck_audit_log_resource_type",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"AuditLogModel(id={self.id!r}, tenant_id={self.tenant_id!r}, "
            f"action={self.action!r}, actor_user_id={self.actor_user_id!r}, "
            f"resource_id={self.resource_id!r}, created_at={self.created_at!r})"
        )


__all__ = ["AuditLogModel"]
