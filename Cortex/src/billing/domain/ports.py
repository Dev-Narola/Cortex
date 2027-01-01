"""What billing needs from storage. Tests can pass a simple fake."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Protocol

from src.billing.domain.entities import EventType, UsageEvent


class UsageEventRepository(Protocol):
    """
    Stores usage events. Every read is for one tenant; there is no method that
    lists all of them.
    """

    def add(self, event: UsageEvent) -> UsageEvent:
        """Store one event."""
        ...

    def aggregate_for_tenant(
        self,
        tenant_id: uuid.UUID,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> dict[str, Any]:
        """Return units and cost per event type, plus ``total_cost_usd``."""

    def summary_for_tenant(
        self,
        tenant_id: uuid.UUID,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> dict[str, Any]:
        """
        Return flat totals: ``requests``, ``embedding_tokens``,
        ``completion_input_tokens``, ``completion_output_tokens``,
        ``rerank_units`` and ``estimated_cost_usd``.
        """

    def list_for_tenant_keyset(
        self,
        tenant_id: uuid.UUID,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
        event_type: EventType | str | None = None,
        limit: int = 50,
        cursor: tuple[datetime, uuid.UUID] | None = None,
    ) -> list[UsageEvent]:
        """Return a page of events, newest first, that are older than ``cursor``
        (``(created_at, id)``)."""


__all__ = ["UsageEventRepository"]
