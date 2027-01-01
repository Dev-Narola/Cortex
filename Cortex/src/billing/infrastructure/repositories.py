"""SQL for usage events. Every query is scoped to one tenant."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from src.billing.domain.entities import EventType, UnitType, UsageEvent
from src.billing.domain.ports import UsageEventRepository
from src.billing.infrastructure.models import UsageEventModel


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _model_to_entity(m: UsageEventModel) -> UsageEvent:
    return UsageEvent(
        id=m.id,
        tenant_id=m.tenant_id,
        event_type=m.event_type,
        units=float(m.units),
        unit_type=m.unit_type,
        cost=float(m.cost_usd),
        provider=m.provider,
        model=m.model,
        resource_id=m.resource_id,
        input_tokens=int(m.input_tokens),
        output_tokens=int(m.output_tokens),
        total_tokens=int(m.total_tokens),
        pricing_version=m.pricing_version,
        created_at=_as_utc(m.created_at),
    )


class UsageEventSqlRepository(UsageEventRepository):
    """Usage events on a sync session. The caller commits."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, event: UsageEvent) -> UsageEvent:
        model = UsageEventModel(
            id=event.id,
            tenant_id=event.tenant_id,
            event_type=event.event_type.value
            if isinstance(event.event_type, EventType)
            else str(event.event_type),
            units=float(event.units),
            unit_type=event.unit_type.value
            if isinstance(event.unit_type, UnitType)
            else str(event.unit_type),
            cost_usd=float(event.cost),
            provider=event.provider,
            model=event.model,
            resource_id=event.resource_id,
            input_tokens=int(event.input_tokens),
            output_tokens=int(event.output_tokens),
            total_tokens=int(event.total_tokens),
            pricing_version=event.pricing_version,
            created_at=event.created_at,
        )
        # A failed write must not poison the caller's transaction.
        with self._session.begin_nested():
            self._session.add(model)
        return _model_to_entity(model)

    def aggregate_for_tenant(
        self,
        tenant_id: uuid.UUID,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> dict[str, Any]:
        """
        Sum units and cost per event type. The result looks like this:

            {
                "embedding":  {"tokens": 12345.0, "cost_usd": 0.024},
                "completion": {"tokens": 9876.0,  "cost_usd": 0.118},
                "total_cost_usd": 0.142,
            }
        """
        stmt = (
            select(
                UsageEventModel.event_type,
                UsageEventModel.unit_type,
                func.coalesce(func.sum(UsageEventModel.units), 0.0).label("units_sum"),
                func.coalesce(func.sum(UsageEventModel.cost_usd), 0.0).label("cost_sum"),
            )
            .where(UsageEventModel.tenant_id == tenant_id)
            .group_by(UsageEventModel.event_type, UsageEventModel.unit_type)
        )
        if since is not None:
            stmt = stmt.where(UsageEventModel.created_at >= _as_utc(since))
        if until is not None:
            stmt = stmt.where(UsageEventModel.created_at < _as_utc(until))
        rows: Sequence = self._session.execute(stmt).all()

        out: dict[str, Any] = {}
        total_cost = 0.0
        for et, ut, units_sum, cost_sum in rows:
            et_s = str(et)
            ut_s = str(ut)
            event = out.setdefault(et_s, {"cost_usd": 0.0})
            event[ut_s] = float(units_sum)
            event["cost_usd"] += float(cost_sum)
            total_cost += float(cost_sum)
        out["total_cost_usd"] = round(total_cost, 6)
        return out

    def summary_for_tenant(
        self,
        tenant_id: uuid.UUID,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> dict[str, Any]:
        # CASE and not ``func.iif``, which PostgreSQL does not have.
        def _sum_where(event_type: str, value: Any) -> Any:
            return func.coalesce(
                func.sum(case((UsageEventModel.event_type == event_type, value), else_=0)),
                0,
            )

        embedding_input = _sum_where("embedding", UsageEventModel.input_tokens)
        completion_input = _sum_where("completion", UsageEventModel.input_tokens)
        completion_output = _sum_where("completion", UsageEventModel.output_tokens)
        rerank_units = _sum_where("rerank", UsageEventModel.units)
        total_cost = func.coalesce(func.sum(UsageEventModel.cost_usd), 0.0)

        stmt = select(
            embedding_input.label("embedding_tokens"),
            completion_input.label("completion_input_tokens"),
            completion_output.label("completion_output_tokens"),
            rerank_units.label("rerank_units"),
            func.count(UsageEventModel.id).label("requests"),
            total_cost.label("estimated_cost_usd"),
        ).where(UsageEventModel.tenant_id == tenant_id)

        if since is not None:
            stmt = stmt.where(UsageEventModel.created_at >= _as_utc(since))
        if until is not None:
            stmt = stmt.where(UsageEventModel.created_at < _as_utc(until))

        row = self._session.execute(stmt).one()
        return {
            "requests": int(row.requests or 0),
            "embedding_tokens": int(row.embedding_tokens or 0),
            "completion_input_tokens": int(row.completion_input_tokens or 0),
            "completion_output_tokens": int(row.completion_output_tokens or 0),
            "rerank_units": int(row.rerank_units or 0),
            "estimated_cost_usd": round(float(row.estimated_cost_usd or 0.0), 6),
        }

    def list_for_tenant_keyset(
        self,
        tenant_id: uuid.UUID,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
        event_type: Any | None = None,
        limit: int = 50,
        cursor: tuple[datetime, uuid.UUID] | None = None,
    ) -> list[UsageEvent]:
        """List events, newest first; ``cursor`` is the ``(created_at, id)`` of the
        last row the caller has."""
        stmt = (
            select(UsageEventModel)
            .where(UsageEventModel.tenant_id == tenant_id)
            .order_by(
                UsageEventModel.created_at.desc(),
                UsageEventModel.id.desc(),
            )
            .limit(max(1, limit))
        )
        if since is not None:
            stmt = stmt.where(UsageEventModel.created_at >= _as_utc(since))
        if until is not None:
            stmt = stmt.where(UsageEventModel.created_at < _as_utc(until))
        if event_type is not None:
            et = event_type.value if isinstance(event_type, EventType) else str(event_type)
            stmt = stmt.where(UsageEventModel.event_type == et)
        if cursor is not None:
            cursor_ts, cursor_id = cursor
            # Rows after the cursor; the id decides between equal timestamps.
            stmt = stmt.where(
                (UsageEventModel.created_at < cursor_ts)
                | ((UsageEventModel.created_at == cursor_ts) & (UsageEventModel.id < cursor_id))
            )
        models = self._session.execute(stmt).scalars().all()
        return [_model_to_entity(m) for m in models]


__all__ = ["UsageEventSqlRepository"]
