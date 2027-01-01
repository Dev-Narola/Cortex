"""The MCP server: JSON-RPC 2.0 methods over Streamable HTTP.

Stateless on purpose: every request carries its credentials, so there is no
session to store, expire or steal.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from fastapi import HTTPException
from sqlalchemy.orm import Session

from src.mcp.application.authentication import Caller
from src.mcp.application.prompts import PROMPTS, list_prompts, render_prompt
from src.mcp.application.resources import RESOURCE_TEMPLATES, RESOURCES, read_resource
from src.mcp.application.tools import TOOLS, call_tool, list_tools
from src.shared.exceptions import BaseAppException

logger = logging.getLogger(__name__)

# Newest first. A client asking for another version gets the newest and decides.
PROTOCOL_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")

PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
INTERNAL_ERROR = -32603
RESOURCE_NOT_FOUND = -32002


class _RpcError(Exception):
    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class MCPMessageRouter:
    def __init__(self, db: Session, caller: Caller) -> None:
        self._db = db
        self._caller = caller

    async def handle(self, raw: bytes) -> dict[str, Any] | None:
        """Answer one message; ``None`` for a notification, which gets no reply."""
        try:
            message = json.loads(raw)
        except ValueError:
            return _error(None, PARSE_ERROR, "Parse error: invalid JSON")
        if not isinstance(message, dict) or not isinstance(message.get("method"), str):
            return _error(None, INVALID_REQUEST, "Invalid request")
        if message.get("id") is None:
            return None  # nothing here acts on a notification

        request_id = message["id"]
        params = message.get("params") or {}
        if not isinstance(params, dict):
            return _error(request_id, INVALID_PARAMS, "params must be an object")
        try:
            result = await self._dispatch(message["method"], params)
        except _RpcError as exc:
            return _error(request_id, exc.code, exc.message)
        except Exception:
            logger.exception("MCP method %s failed", message["method"])
            return _error(request_id, INTERNAL_ERROR, "Internal error")
        return {"jsonrpc": "2.0", "id": request_id, "result": result}

    async def _dispatch(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        match method:
            case "initialize":
                asked = params.get("protocolVersion")
                return {
                    "protocolVersion": asked if asked in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0],
                    "capabilities": {"tools": {}, "resources": {}, "prompts": {}},
                    "serverInfo": {"name": "Cortex", "version": "1.0.0"},
                }
            case "ping":
                return {}
            case "tools/list":
                return {"tools": list_tools(self._caller.role)}
            case "tools/call":
                return await self._call_tool(params)
            case "resources/list":
                return {"resources": RESOURCES}
            case "resources/templates/list":
                return {"resourceTemplates": RESOURCE_TEMPLATES}
            case "resources/read":
                try:
                    content = await asyncio.to_thread(
                        read_resource, self._db, self._caller, str(params.get("uri"))
                    )
                except BaseAppException as exc:
                    raise _RpcError(RESOURCE_NOT_FOUND, exc.message) from exc
                return {"contents": [content]}
            case "prompts/list":
                return {"prompts": list_prompts()}
            case "prompts/get":
                name, arguments = params.get("name"), params.get("arguments") or {}
                if name not in PROMPTS:
                    raise _RpcError(INVALID_PARAMS, f"Unknown prompt: {name}")
                if not isinstance(arguments, dict):
                    raise _RpcError(INVALID_PARAMS, "arguments must be an object")
                try:
                    return render_prompt(name, arguments)
                except KeyError as exc:
                    raise _RpcError(INVALID_PARAMS, f"Missing argument: {exc.args[0]}") from exc
        raise _RpcError(METHOD_NOT_FOUND, f"Method not found: {method}")

    async def _call_tool(self, params: dict[str, Any]) -> dict[str, Any]:
        name, arguments = params.get("name"), params.get("arguments") or {}
        # A tool the role can't use looks the same as one that doesn't exist.
        if name not in TOOLS or self._caller.role not in TOOLS[name].roles:
            raise _RpcError(INVALID_PARAMS, f"Unknown tool: {name}")
        if not isinstance(arguments, dict):
            raise _RpcError(INVALID_PARAMS, "arguments must be an object")
        try:
            result = await call_tool(self._db, self._caller, name, arguments)
        # Errors the model can act on (bad argument, not found, over a limit)
        # belong in the result, not in a protocol error.
        except BaseAppException as exc:
            return _tool_error(exc.message)
        except HTTPException as exc:
            detail: dict[str, Any] = exc.detail if isinstance(exc.detail, dict) else {}
            return _tool_error(str(detail.get("message", exc.detail)))
        except Exception:
            # Such as the model provider being down. The text may hold secrets.
            logger.exception("MCP tool %s failed", name)
            return _tool_error("The tool failed. Try again later.")
        return {
            "content": [{"type": "text", "text": json.dumps(result, default=str)}],
            "structuredContent": result,
        }


def _tool_error(message: str) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": message}], "isError": True}


def _error(request_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": message}}


__all__ = ["MCPMessageRouter", "PROTOCOL_VERSIONS"]
