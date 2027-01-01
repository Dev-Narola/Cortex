"""REST API for usage and cost, always for the caller's own tenant."""

from __future__ import annotations

import base64
import json
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from src.billing.application.usage_service import UsageService
from src.billing.infrastructure.repositories import UsageEventSqlRepository
from src.core.dependencies import get_current_user, get_db, require_admin

# ``/usage/events`` is outside ``/tenants``, so it needs its own router.
router = APIRouter(prefix="/tenants", tags=["billing"])
admin_router = APIRouter(tags=["billing"])


class TenantUsageResponse(BaseModel):
    tenant_id: uuid.UUID
    period_start: datetime | None
    period_end: datetime | None
    total_cost_usd: float
    by_event: dict[str, dict[str, float]] = Field(default_factory=dict)


class UsageSummaryResponse(BaseModel):
    """Usage totals of a period."""

    period: dict[str, datetime] = Field(
        description="Inclusive lower / exclusive upper bound (UTC)."
    )
    requests: int = Field(
        description="Model calls in the period (chat, embedding, ranking)."
    )
    embedding_tokens: int = Field(
        description="Sum of input_tokens for embedding events."
    )
    completion_input_tokens: int = Field(
        description="Sum of input_tokens for completion events."
    )
    completion_output_tokens: int = Field(
        description="Sum of output_tokens for completion events."
    )
    rerank_units: int = Field(
        description="Ranked passages, from events of before 2027. Ranking now counts as a completion."
    )
    estimated_cost_usd: float = Field(
        description="Total cost for the period, in USD."
    )


class UsageEventSchema(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID
    event_type: str
    units: float
    unit_type: str
    cost_usd: float
    provider: str | None = None
    model: str | None = None
    resource_id: str | None = None
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    # The price list that gave ``cost_usd``.
    pricing_version: str | None = None
    created_at: datetime


class UsageEventListResponse(BaseModel):
    """One page of usage events."""

    items: list[UsageEventSchema]
    next_cursor: str | None = Field(
        default=None,
        description="Opaque cursor for the next page. ``None`` if there are no more rows.",
    )


def _build_service(db: Session) -> UsageService:
    return UsageService(repository=UsageEventSqlRepository(db))


def _event_to_schema(e: Any) -> UsageEventSchema:
    return UsageEventSchema(
        id=e.id,
        tenant_id=e.tenant_id,
        event_type=e.event_type.value
        if hasattr(e.event_type, "value")
        else str(e.event_type),
        units=e.units,
        unit_type=e.unit_type.value
        if hasattr(e.unit_type, "value")
        else str(e.unit_type),
        cost_usd=e.cost,
        provider=e.provider,
        model=e.model,
        resource_id=e.resource_id,
        input_tokens=int(e.input_tokens),
        output_tokens=int(e.output_tokens),
        total_tokens=int(e.total_tokens),
        pricing_version=e.pricing_version,
        created_at=e.created_at,
    )


def _decode_cursor(cursor: str | None) -> tuple[datetime, uuid.UUID] | None:
    """Read a cursor. A missing or broken one gives ``None``: the first page."""
    if not cursor:
        return None
    try:
        raw = base64.urlsafe_b64decode(cursor.encode("ascii"))
        payload = json.loads(raw.decode("utf-8"))
        return (
            datetime.fromisoformat(payload["created_at"]),
            uuid.UUID(payload["id"]),
        )
    except (ValueError, KeyError, TypeError):
        return None


def _encode_cursor(created_at: datetime, row_id: uuid.UUID) -> str:
    """Pack the last row of a page; ``_decode_cursor`` reads it back."""
    payload = {
        "created_at": created_at.isoformat(),
        "id": str(row_id),
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii")


@router.get(
    "/me/usage",
    response_model=TenantUsageResponse,
    summary="Per-tenant usage aggregate (cost, units, by event type)",
)
def get_my_usage(
    period_start: datetime | None = Query(
        default=None,
        description="Inclusive lower bound (UTC). Defaults to the start of the current calendar month.",
    ),
    period_end: datetime | None = Query(
        default=None,
        description="Exclusive upper bound (UTC). Defaults to now.",
    ),
    user_tenant: tuple[Any, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TenantUsageResponse:
    """
    Return the workspace's usage and cost per event type.

    Without dates, the period is the current calendar month (UTC) until now.
    """
    _, tenant = user_tenant
    if period_start is None:
        now = datetime.now(UTC)
        period_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if period_end is None:
        period_end = datetime.now(UTC)

    service = _build_service(db)
    aggregate = service.aggregate_for_tenant(
        tenant.id, since=period_start, until=period_end
    )

    total = float(aggregate.pop("total_cost_usd", 0.0) or 0.0)

    return TenantUsageResponse(
        tenant_id=tenant.id,
        period_start=period_start,
        period_end=period_end,
        total_cost_usd=total,
        by_event=aggregate,
    )


@router.get(
    "/me/usage/summary",
    response_model=UsageSummaryResponse,
    summary="Usage totals for the workspace",
)
def get_my_usage_summary(
    period_start: datetime | None = Query(default=None),
    period_end: datetime | None = Query(default=None),
    user_tenant: tuple[Any, Any] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UsageSummaryResponse:
    """
    Return the workspace's usage and cost as one flat set of totals.

    Without dates, the period is the current calendar month (UTC) until now.
    """
    _, tenant = user_tenant
    if period_start is None:
        now = datetime.now(UTC)
        period_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if period_end is None:
        period_end = datetime.now(UTC)

    service = _build_service(db)
    summary = service.summary_for_tenant(
        tenant.id, since=period_start, until=period_end
    )
    return UsageSummaryResponse(
        period={"from": period_start, "to": period_end},
        **summary,
    )


@admin_router.get(
    "/usage/events",
    response_model=UsageEventListResponse,
    summary="Tenant usage events with date filters + cursor pagination (owner/admin)",
)
def list_usage_events(
    start_date: datetime | None = Query(
        default=None,
        description="Inclusive lower bound (UTC).",
    ),
    end_date: datetime | None = Query(
        default=None,
        description="Exclusive upper bound (UTC).",
    ),
    event_type: str | None = Query(default=None),
    limit: int = Query(50, ge=1, le=500),
    cursor: str | None = Query(
        default=None,
        description="Opaque keyset cursor returned by a previous call.",
    ),
    user_tenant: tuple[Any, Any] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UsageEventListResponse:
    """
    Return the workspace's usage events, newest first. Owners and admins only.

    To get the next page, send `next_cursor` as `cursor`.
    """
    _, tenant = user_tenant

    service = _build_service(db)
    decoded = _decode_cursor(cursor)
    events = service.list_for_tenant_keyset(
        tenant_id=tenant.id,
        since=start_date,
        until=end_date,
        event_type=event_type,
        limit=limit,
        cursor=decoded,
    )
    next_cursor: str | None = None
    if len(events) == limit and events:
        last = events[-1]
        next_cursor = _encode_cursor(last.created_at, last.id)
    return UsageEventListResponse(
        items=[_event_to_schema(e) for e in events],
        next_cursor=next_cursor,
    )


__all__ = [
    "admin_router",
    "router",
    "get_my_usage",
    "get_my_usage_summary",
    "list_usage_events",
]
