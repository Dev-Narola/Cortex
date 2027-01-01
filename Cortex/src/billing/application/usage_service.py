"""Prices a model call and stores it as a usage event; reads usage per tenant."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from src.billing.application.cost_calculator import CostCalculator
from src.billing.domain.entities import EventType, UnitType, UsageEvent
from src.billing.domain.ports import UsageEventRepository


class UsageService:
    def __init__(
        self, repository: UsageEventRepository, cost_calculator: CostCalculator | None = None
    ) -> None:
        self._repo = repository
        self._cost = cost_calculator or CostCalculator()

    def record(
        self,
        *,
        tenant_id: uuid.UUID,
        event_type: EventType,
        units: float,
        unit_type: UnitType,
        provider: str,
        model: str,
        resource_id: str | None = None,
        input_tokens: int = 0,
        output_tokens: int = 0,
    ) -> UsageEvent:
        """The price version is stored with the event, so a later price change
        does not rewrite history."""
        return self._repo.add(
            UsageEvent(
                tenant_id=tenant_id,
                event_type=event_type,
                units=units,
                unit_type=unit_type,
                cost=self._cost.estimate(
                    event_type=event_type.value,
                    model=model,
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                ),
                provider=provider,
                model=model,
                resource_id=resource_id,
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                total_tokens=input_tokens + output_tokens,
                pricing_version=self._cost.rate_version,
            )
        )

    def aggregate_for_tenant(
        self, tenant_id: uuid.UUID, *, since: datetime | None = None, until: datetime | None = None
    ) -> dict[str, Any]:
        return self._repo.aggregate_for_tenant(tenant_id, since=since, until=until)

    def summary_for_tenant(
        self, tenant_id: uuid.UUID, *, since: datetime | None = None, until: datetime | None = None
    ) -> dict[str, Any]:
        return self._repo.summary_for_tenant(tenant_id, since=since, until=until)

    def list_for_tenant_keyset(
        self,
        tenant_id: uuid.UUID,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
        event_type: str | None = None,
        limit: int = 50,
        cursor: tuple[datetime, uuid.UUID] | None = None,
    ) -> list[UsageEvent]:
        return self._repo.list_for_tenant_keyset(
            tenant_id, since=since, until=until, event_type=event_type, limit=limit, cursor=cursor
        )


__all__ = ["UsageService"]
