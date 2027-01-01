"""Operational endpoints: liveness, readiness, metrics and status.

Liveness never checks a dependency: a restart does not repair Postgres.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from typing import Any

from fastapi import APIRouter, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import text

from src.core import redis_client
from src.core.config import settings
from src.core.database import SessionLocal
from src.observability.infrastructure.metrics import render_latest

logger = logging.getLogger(__name__)
router = APIRouter(tags=["observability"])

_STARTED = time.monotonic()


@router.get("/health/live", include_in_schema=False)
@router.get("/health", summary="Liveness: the process is up")
def health() -> dict[str, str]:
    return {"status": "ok"}


def _ping_database() -> None:
    with SessionLocal() as session:
        session.execute(text("SELECT 1"))


async def _ping_redis() -> None:
    if not await redis_client.ping():
        raise ConnectionError("no PONG")


async def _check_dependencies() -> dict[str, str]:
    async def check(name: str, probe: Any) -> str:
        try:
            await asyncio.wait_for(probe, timeout=settings.HEALTH_CHECK_TIMEOUT)
        except Exception as exc:  # noqa: BLE001 - any failure means "not ready"
            logger.warning("readiness check failed for %s: %s", name, exc)
            return f"error: {type(exc).__name__}"
        return "ok"

    database, redis = await asyncio.gather(
        check("database", asyncio.to_thread(_ping_database)), check("redis", _ping_redis())
    )
    return {"database": database, "redis": redis}


@router.get("/health/ready", summary="Readiness: Postgres and Redis answer")
async def health_ready() -> JSONResponse:
    checks = await _check_dependencies()
    ready = all(value == "ok" for value in checks.values())
    return JSONResponse(
        status_code=status.HTTP_200_OK if ready else status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"status": "ready" if ready else "not_ready", "checks": checks},
    )


@router.get("/metrics", summary="Prometheus metrics")
def metrics() -> Response:
    payload, content_type = render_latest()
    return Response(content=payload, media_type=content_type)


@router.get("/system/status", summary="Version, uptime and dependency status")
async def system_status() -> dict[str, Any]:
    checks = await _check_dependencies()
    # Same rule as ingestion's get_s3_storage; the bucket name is not echoed.
    checks["s3_storage"] = "s3" if settings.S3_BUCKET else "local"
    return {
        "status": "degraded" if any("error" in v for v in checks.values()) else "healthy",
        "version": settings.APP_VERSION,
        "environment": settings.ENVIRONMENT,
        "git_sha": os.getenv("CORTEX_IMAGE_TAG", "dev"),
        "uptime_seconds": int(time.monotonic() - _STARTED),
        "services": checks,
    }


__all__ = ["router"]
