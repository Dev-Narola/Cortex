"""Collects the routers of every context.

``main.py`` mounts them under ``/api/v1`` (REST) and at the root (WebSocket). The
health, metrics and GraphQL routes are mounted there directly.
"""

from __future__ import annotations

from fastapi import APIRouter

from src.agents.interface.rest.routes import router as agents_router
from src.billing.interface.rest.routes import admin_router as billing_admin_router
from src.billing.interface.rest.routes import router as billing_router
from src.conversation.interface.rest.routes import router as conversation_router
from src.conversation.interface.websocket.routes import router as conversation_ws_router
from src.identity.interface.rest.routes import router as identity_router
from src.ingestion.interface.rest.routes import router as ingestion_router
from src.ingestion.interface.websocket.routes import router as ingestion_ws_router
from src.knowledge_graph.interface.rest.routes import router as graph_router
from src.mcp.interface.rest.routes import router as mcp_router
from src.observability.interface.rest.audit_routes import router as audit_router
from src.retrieval.interface.rest.routes import router as retrieval_router

api_router = APIRouter()
api_router.include_router(identity_router)
api_router.include_router(ingestion_router)
api_router.include_router(retrieval_router)
api_router.include_router(conversation_router)
api_router.include_router(audit_router)
api_router.include_router(billing_router)
api_router.include_router(billing_admin_router)
api_router.include_router(agents_router)
api_router.include_router(graph_router)
api_router.include_router(mcp_router)

ws_router = APIRouter()
ws_router.include_router(conversation_ws_router)
ws_router.include_router(ingestion_ws_router)


__all__ = ["api_router", "ws_router"]
