"""The shared async Redis client."""

import logging

import redis.asyncio as redis

from .config import settings

logger = logging.getLogger(__name__)

_client: redis.Redis | None = None


async def init_redis() -> None:
    """Create the client. An unreachable Redis is logged, not fatal.

    The client is kept either way: it connects on use, so it recovers by itself.
    """
    global _client
    _client = redis.Redis.from_url(
        settings.REDIS_URL,
        decode_responses=True,
        max_connections=20,
        socket_connect_timeout=2,
        # No socket_timeout: pub/sub listeners wait for as long as it is quiet.
        health_check_interval=30,
    )
    if not await ping():
        logger.warning("Redis is unreachable; caching is off until it is back")


async def close_redis() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
    _client = None


async def get_redis() -> redis.Redis:
    if _client is None:
        raise RuntimeError("Redis is not initialised (init_redis has not run).")
    return _client


async def ping() -> bool:
    try:
        return bool(_client and await _client.ping())
    except Exception:  # noqa: BLE001 - any failure means "not reachable"
        return False
