"""Rate limits per tenant, API key, user and login, and the monthly token cap.

A ``tenant_limits`` row overrides the defaults. The windows are fixed
(``INCR`` + ``EXPIRE``). When Redis is down, requests pass: a cache outage must
not become an API outage.
"""

from __future__ import annotations

import logging
import time
from datetime import UTC, datetime

import redis
from fastapi import HTTPException, status

from src.core.config import settings

logger = logging.getLogger(__name__)

_client: redis.Redis | None = None


def _redis() -> redis.Redis:
    global _client
    if _client is None:
        _client = redis.Redis.from_url(
            settings.REDIS_URL, socket_timeout=0.5, socket_connect_timeout=0.5
        )
    return _client


def _too_many(message: str, data: dict, retry_after: int) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail={"message": message, "code": 429, "data": data},
        headers={"Retry-After": str(max(1, retry_after))},
    )


def enforce(scope: str, ident: str, limit: int, window: int = 60) -> None:
    """Count one request for ``scope:ident``; raise 429 above ``limit`` per
    ``window`` seconds. A limit of zero or less means no limit."""
    if limit <= 0:
        return
    now = int(time.time())
    key = f"cortex:rl:req:{scope}:{ident}:{now // window}"
    try:
        pipe = _redis().pipeline()
        pipe.incr(key)
        pipe.expire(key, window + 1)
        count = int(pipe.execute()[0])
    except redis.RedisError as exc:
        logger.warning("rate_limit.redis_unavailable scope=%s error=%s", scope, exc)
        return
    if count > limit:
        per = {60: "minute", 3600: "hour"}.get(window, f"{window} seconds")
        raise _too_many(
            f"Rate limit exceeded ({limit} requests/{per} for {scope}).",
            {"scope": scope, "limit": limit},
            window - now % window,
        )


def _overrides(db, tenant_id):
    from src.limits.infrastructure.models import TenantLimitsModel

    return db.get(TenantLimitsModel, tenant_id)


def enforce_tenant(db, tenant_id) -> None:
    row = _overrides(db, tenant_id)
    enforce(
        "tenant",
        str(tenant_id),
        row.requests_per_minute if row else settings.TENANT_REQUESTS_PER_MINUTE,
    )


def enforce_agent_run(db, tenant_id) -> None:
    row = _overrides(db, tenant_id)
    enforce(
        "agent",
        str(tenant_id),
        row.agent_execution_limit if row else settings.TENANT_AGENT_RUNS_PER_HOUR,
        window=3600,
    )
    enforce_token_budget(db, tenant_id)


def enforce_token_budget(db, tenant_id) -> None:
    """Refuse a question once the tenant's monthly token cap is spent. Only
    tenants with a ``tenant_limits`` row have a cap."""
    row = _overrides(db, tenant_id)
    if row is None or row.token_limit <= 0:
        return
    from sqlalchemy import func, select

    from src.billing.infrastructure.models import UsageEventModel

    now = datetime.now(UTC)
    # shortcut: sums the month's usage rows per question; keep a counter once a
    # tenant writes more than ~100k of them a month.
    used = db.scalar(
        select(func.coalesce(func.sum(UsageEventModel.total_tokens), 0)).where(
            UsageEventModel.tenant_id == tenant_id,
            UsageEventModel.created_at >= now.replace(day=1, hour=0, minute=0, second=0, microsecond=0),
        )
    )
    if used >= row.token_limit:
        raise _too_many(
            "This workspace has used its monthly token limit.",
            {"scope": "tokens", "limit": row.token_limit, "used": int(used)},
            86_400,
        )


def enforce_api_key(db, api_key, tenant_id) -> None:
    enforce("key", str(api_key.id), api_key.rate_limit_per_min or settings.API_KEY_REQUESTS_PER_MINUTE)
    enforce_tenant(db, tenant_id)


__all__ = [
    "enforce",
    "enforce_agent_run",
    "enforce_api_key",
    "enforce_tenant",
    "enforce_token_budget",
]
