"""Database access for the audit log: append and read, never update or delete."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from src.observability.domain.entities import AuditAction, AuditEvent
from src.observability.domain.ports import AuditRepository
from src.observability.infrastructure.models import AuditLogModel


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _model_to_entity(m: AuditLogModel) -> AuditEvent:
    return AuditEvent(
        id=m.id,
        tenant_id=m.tenant_id,
        action=m.action,
        actor_user_id=m.actor_user_id,
        actor_api_key_id=m.actor_api_key_id,
        resource_type=m.resource_type,
        resource_id=m.resource_id,
        metadata=dict(m.metadata_json or {}),
        ip_address=m.ip_address,
        created_at=_as_utc(m.created_at),
    )


class AuditSqlRepository(AuditRepository):
    """The audit log on a sync session. The caller commits."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def append(self, event: AuditEvent) -> AuditEvent:
        """Add one event. This is the only write to the audit log."""
        model = AuditLogModel(
            id=event.id,
            tenant_id=event.tenant_id,
            action=event.action.value
            if isinstance(event.action, AuditAction)
            else str(event.action),
            actor_user_id=event.actor_user_id,
            actor_api_key_id=event.actor_api_key_id,
            resource_type=event.resource_type,
            resource_id=event.resource_id,
            metadata_json=dict(event.metadata or {}),
            ip_address=event.ip_address,
            created_at=event.created_at,
        )
        # A failed write must not poison the caller's transaction.
        with self._session.begin_nested():
            self._session.add(model)
        return _model_to_entity(model)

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
        """List a tenant's events, newest first. The route checks the caller's role."""
        stmt = (
            select(AuditLogModel)
            .where(AuditLogModel.tenant_id == tenant_id)
            .order_by(
                AuditLogModel.created_at.desc(),
                AuditLogModel.id.desc(),
            )
            .limit(max(1, limit))
        )
        if actor_user_id is not None:
            stmt = stmt.where(AuditLogModel.actor_user_id == actor_user_id)
        if action is not None:
            stmt = stmt.where(AuditLogModel.action == action)
        if resource_type is not None:
            stmt = stmt.where(AuditLogModel.resource_type == resource_type)
        if since is not None:
            stmt = stmt.where(AuditLogModel.created_at >= _as_utc(since))
        if until is not None:
            stmt = stmt.where(AuditLogModel.created_at < _as_utc(until))
        if cursor is not None:
            cursor_ts, cursor_id = cursor
            # Rows after the cursor; the id decides between equal timestamps.
            stmt = stmt.where(
                or_(
                    AuditLogModel.created_at < cursor_ts,
                    (AuditLogModel.created_at == cursor_ts)
                    & (AuditLogModel.id < cursor_id),
                )
            )
        models: Sequence[AuditLogModel] = self._session.execute(stmt).scalars().all()
        return [_model_to_entity(m) for m in models]


__all__ = ["AuditSqlRepository"]
