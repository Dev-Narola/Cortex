"""REST API of the audit log, read-only and for owners and admins.

The tenant comes from the login token, never from a parameter, so nobody can
read another tenant's log.
"""

from __future__ import annotations

import base64
import json
import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.core.dependencies import get_db, require_admin
from src.observability.infrastructure.repositories import AuditSqlRepository

router = APIRouter(tags=["audit"])


class AuditEventSchema(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID
    action: str
    actor_user_id: uuid.UUID | None = None
    actor_api_key_id: uuid.UUID | None = None
    resource_type: str | None = None
    resource_id: str | None = None
    metadata: dict[str, Any] = {}
    ip_address: str | None = None
    created_at: datetime


class AuditEventListResponse(BaseModel):
    items: list[AuditEventSchema]
    next_cursor: str | None = None


def _encode_cursor(created_at: datetime, row_id: uuid.UUID) -> str:
    payload = {
        "created_at": created_at.isoformat(),
        "id": str(row_id),
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii")


def _decode_cursor(cursor: str | None) -> tuple[datetime, uuid.UUID] | None:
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


def _event_to_schema(e: Any) -> AuditEventSchema:
    return AuditEventSchema(
        id=e.id,
        tenant_id=e.tenant_id,
        action=e.action.value if hasattr(e.action, "value") else str(e.action),
        actor_user_id=e.actor_user_id,
        actor_api_key_id=e.actor_api_key_id,
        resource_type=e.resource_type,
        resource_id=e.resource_id,
        metadata=dict(e.metadata or {}),
        ip_address=e.ip_address,
        created_at=e.created_at,
    )


@router.get(
    "/audit-log",
    response_model=AuditEventListResponse,
    summary="Tenant audit log (owner/admin only)",
)
def list_audit_log(
    actor_user_id: uuid.UUID | None = Query(default=None),
    action: str | None = Query(default=None),
    resource_type: str | None = Query(default=None),
    start_date: datetime | None = Query(default=None),
    end_date: datetime | None = Query(default=None),
    limit: int = Query(50, ge=1, le=500),
    cursor: str | None = Query(default=None),
    user_tenant: tuple[Any, Any] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AuditEventListResponse:
    """
    Return the workspace's audit log, newest first. Owners and admins only.

    To get the next page, send `next_cursor` as `cursor`.
    """
    _, tenant = user_tenant

    decoded = _decode_cursor(cursor)
    events = AuditSqlRepository(db).list_for_tenant(
        tenant.id,
        actor_user_id=actor_user_id,
        action=action,
        resource_type=resource_type,
        since=start_date,
        until=end_date,
        limit=limit,
        cursor=decoded,
    )
    next_cursor: str | None = None
    if len(events) == limit and events:
        last = events[-1]
        next_cursor = _encode_cursor(last.created_at, last.id)
    return AuditEventListResponse(
        items=[_event_to_schema(e) for e in events],
        next_cursor=next_cursor,
    )


__all__ = ["router", "list_audit_log"]
