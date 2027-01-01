"""JSON cache in Redis. Best effort: when Redis fails, reads miss, writes do nothing."""

import json
import logging
from typing import Any

from src.core.redis_client import get_redis

logger = logging.getLogger(__name__)


async def get_cache(key: str) -> Any | None:
    try:
        redis = await get_redis()
        value = await redis.get(key)
        return json.loads(value) if value else None
    except Exception as exc:  # noqa: BLE001
        logger.warning("Cache read failed: %s", exc)
        return None


async def set_cache(key: str, value: Any, ttl_seconds: int = 60) -> None:
    try:
        redis = await get_redis()
        await redis.set(key, json.dumps(value), ex=ttl_seconds)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Cache write failed: %s", exc)


async def invalidate_cache(key: str) -> None:
    """A failure leaves the old value until its TTL ends."""
    try:
        redis = await get_redis()
        await redis.delete(key)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Cache delete failed: %s", exc)


def _search_version_key(tenant_id) -> str:
    return f"search_version:{tenant_id}"


async def get_search_version(tenant_id) -> int:
    """Per-tenant search-cache generation (0 if Redis is unavailable)."""
    return int(await get_cache(_search_version_key(tenant_id)) or 0)


async def bump_search_version(tenant_id) -> None:
    """Invalidate every cached search result of a tenant in O(1)."""
    try:
        redis = await get_redis()
        await redis.incr(_search_version_key(tenant_id))
    except Exception as exc:  # noqa: BLE001 - results stay cached until their TTL
        logger.warning("Search cache reset failed: %s", exc)
