"""``/ws/ingestion``: sends a tenant's document status changes to the browser.

The JWT comes in the ``Authorization`` header or as ``?token=``, because a browser
cannot set headers on a WebSocket.
"""

from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from src.core.dependencies import _resolve_jwt_user, get_db
from src.core.redis_client import get_redis
from src.ingestion.infrastructure.status_events import channel
from src.shared.exceptions import UnauthorizedException

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ws/ingestion", tags=["websocket"])

_CLOSE_UNAUTHORIZED = 4401
_CLOSE_RATE_LIMITED = 4429
_CLOSE_UNAVAILABLE = 1011


async def _resolve_token(websocket: WebSocket) -> str | None:
    auth = websocket.headers.get("Authorization")
    if auth and auth.lower().startswith("bearer "):
        return auth.split(None, 1)[1].strip()
    return websocket.query_params.get("token")


@router.websocket("")
@router.websocket("/")
async def ingestion_websocket_endpoint(
    websocket: WebSocket,
    db: Session = Depends(get_db),
) -> None:
    # Authenticate before accepting: the browser then sees a refused connection, not
    # one that opens and closes again and again.
    token = await _resolve_token(websocket)
    if not token:
        await websocket.close(code=_CLOSE_UNAUTHORIZED)
        return

    try:
        user_tenant = await asyncio.to_thread(_resolve_jwt_user, token, db)
    except UnauthorizedException as exc:
        logger.info("Ingestion WebSocket auth failed: %s", exc.message)
        await websocket.close(code=_CLOSE_UNAUTHORIZED)
        return
    except HTTPException:
        await websocket.close(code=_CLOSE_RATE_LIMITED)
        return
    except Exception as exc:  # noqa: BLE001
        logger.exception("Ingestion WebSocket auth unexpected error: %s", exc)
        await websocket.close(code=_CLOSE_UNAUTHORIZED)
        return

    user, tenant = user_tenant
    tenant_id, user_id = tenant.id, user.id
    # The socket lives as long as the tab: do not hold a pooled connection too.
    await asyncio.to_thread(db.close)
    await websocket.accept()
    logger.info("Ingestion WebSocket connected: tenant=%s user=%s", tenant_id, user_id)

    try:
        redis = await get_redis()
        pubsub = redis.pubsub()
        await pubsub.subscribe(channel(tenant_id))
    except Exception as exc:  # noqa: BLE001
        # No live channel: close so the client falls back to polling.
        logger.warning("Ingestion WebSocket: status channel unavailable: %s", exc)
        await websocket.close(code=_CLOSE_UNAVAILABLE)
        return

    async def forward() -> None:
        async for message in pubsub.listen():
            if message.get("type") == "message":
                await websocket.send_text(message["data"])

    async def receive() -> None:
        while True:
            if await websocket.receive_text() == "ping":
                await websocket.send_text("pong")

    tasks = [asyncio.create_task(forward()), asyncio.create_task(receive())]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            error = task.exception()
            if error and not isinstance(error, WebSocketDisconnect):
                logger.warning("Ingestion WebSocket error: %s", error)
    finally:
        for task in tasks:
            task.cancel()
        try:
            await pubsub.unsubscribe()
            await pubsub.aclose()
        except Exception:  # noqa: BLE001 - connection is going away anyway
            pass
        logger.info("Ingestion WebSocket disconnected: tenant=%s", tenant_id)


__all__ = ["router"]
