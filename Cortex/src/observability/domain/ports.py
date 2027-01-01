"""What the audit log needs from storage.

There is no update or delete on purpose: the audit log is append-only.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Protocol

from src.observability.domain.entities import AuditEvent


class AuditRepository(Protocol):
    """Stores audit events. Every read is for one tenant."""

    def append(self, event: AuditEvent) -> AuditEvent:
        """Store one event."""
        ...

    def list_for_tenant(
        self,
        tenant_id: uuid.UUID,
        *,
        actor_user_id: uuid.UUID | None = None,
        action: str | None = None,
        resource_type: str | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
        limit: int = 200,
        cursor: tuple[datetime, uuid.UUID] | None = None,
    ) -> list[AuditEvent]:
        """Return a page of events, newest first, that are older than ``cursor``
        (``(created_at, id)``)."""


__all__ = ["AuditRepository"]
