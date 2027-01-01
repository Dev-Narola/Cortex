"""Writes audit events for privileged actions.

Never raises: the action has already happened. A lost row is a gap in the
security record, so it is logged at CRITICAL and counted
(``cortex_audit_recording_failures_total``).
"""

from __future__ import annotations

import logging
import uuid
from typing import Any

from sqlalchemy.orm import Session

from src.observability.domain.entities import AuditAction, AuditEvent
from src.observability.infrastructure.metrics import AUDIT_RECORDING_FAILURES_TOTAL
from src.observability.infrastructure.repositories import AuditSqlRepository

logger = logging.getLogger(__name__)


def record_audit(
    db: Session,
    *,
    tenant_id: uuid.UUID,
    action: AuditAction,
    actor_user_id: uuid.UUID | None = None,
    actor_api_key_id: uuid.UUID | None = None,
    resource_type: str | None = None,
    resource_id: uuid.UUID | str | None = None,
    metadata: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> None:
    """Add the event to ``db``'s transaction (caller commits)."""
    try:
        AuditSqlRepository(db).append(
            AuditEvent(
                tenant_id=tenant_id,
                action=action,
                actor_user_id=actor_user_id,
                actor_api_key_id=actor_api_key_id,
                resource_type=resource_type,
                resource_id=str(resource_id) if resource_id else None,
                metadata=metadata or {},
                ip_address=ip_address,
            )
        )
    except Exception:  # noqa: BLE001 - see the module docstring
        AUDIT_RECORDING_FAILURES_TOTAL.labels(action=action.value).inc()
        logger.critical(
            "Audit event lost (tenant=%s action=%s)", tenant_id, action.value, exc_info=True
        )


__all__ = ["record_audit"]
