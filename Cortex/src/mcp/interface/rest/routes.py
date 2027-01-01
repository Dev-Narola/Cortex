"""``POST /api/v1/mcp``: the Streamable HTTP endpoint for MCP clients.

Authenticate with an API key (``X-API-Key``) or a login token
(``Authorization: Bearer``).
"""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from src.core.dependencies import get_db
from src.mcp.application.authentication import authenticate
from src.mcp.application.message_router import MCPMessageRouter

router = APIRouter(prefix="/mcp", tags=["MCP"])


@router.post("", summary="MCP endpoint (JSON-RPC 2.0)")
async def mcp_json_rpc(request: Request, db: Session = Depends(get_db)) -> Response:
    caller = await asyncio.to_thread(
        authenticate,
        db,
        api_key=request.headers.get("x-api-key"),
        authorization=request.headers.get("authorization"),
    )
    reply = await MCPMessageRouter(db, caller).handle(await request.body())
    return Response(status_code=202) if reply is None else JSONResponse(reply)


__all__ = ["router"]
