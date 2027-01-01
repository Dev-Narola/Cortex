"""Live document-status events.

The worker publishes every status change to a Redis channel of the tenant. The
``/ws/ingestion`` socket forwards them to the browser, which reads
``{"type": "ingestion.status", "document_id", "status", "timestamp"}``.
"""

from __future__ import annotations

import json
import time
import uuid

from src.core.redis_client import get_redis
from src.ingestion.domain.entities import DocumentStatus


def channel(tenant_id: uuid.UUID | str) -> str:
    return f"cortex:ingestion:{tenant_id}"


def status_message(document_id: uuid.UUID | str, status: DocumentStatus | str) -> str:
    return json.dumps(
        {
            "type": "ingestion.status",
            "document_id": str(document_id),
            "status": status.value if isinstance(status, DocumentStatus) else str(status),
            "timestamp": int(time.time() * 1000),
        }
    )


async def publish_status(
    tenant_id: uuid.UUID | str, document_id: uuid.UUID | str, status: DocumentStatus | str
) -> None:
    """Raises if Redis is unavailable: the caller decides what that means."""
    redis = await get_redis()
    await redis.publish(channel(tenant_id), status_message(document_id, status))
