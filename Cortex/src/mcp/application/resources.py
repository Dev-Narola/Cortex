"""MCP resources: tenant data addressed by a ``cortex://`` URI."""

from __future__ import annotations

import json
import re
import uuid
from typing import Any

from sqlalchemy.orm import Session

from src.mcp.application.authentication import Caller
from src.shared.exceptions import NotFoundException

RESOURCES = [
    {
        "uri": "cortex://tenant/settings",
        "name": "Workspace",
        "description": "The workspace's name and plan",
        "mimeType": "application/json",
    }
]

RESOURCE_TEMPLATES = [
    {
        "uriTemplate": "cortex://knowledge/document/{id}",
        "name": "Document",
        "description": "One document's text",
        "mimeType": "application/json",
    },
    {
        "uriTemplate": "cortex://graph/entity/{id}",
        "name": "Graph entity",
        "description": "One knowledge graph entity and its neighbours",
        "mimeType": "application/json",
    },
]

_URI = re.compile(r"cortex://(knowledge/document|graph/entity)/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})", re.IGNORECASE)


def read_resource(db: Session, caller: Caller, uri: str) -> dict[str, Any]:
    return {"uri": uri, "mimeType": "application/json", "text": json.dumps(_read(db, caller, uri))}


def _read(db: Session, caller: Caller, uri: str) -> dict[str, Any]:
    from src.identity.infrastructure.repositories import TenantRepository
    from src.knowledge_graph.application.query.traversal import GraphTraversalService
    from src.knowledge_graph.infrastructure.repositories import GraphEntityRepository
    from src.mcp.application.tools import TOOLS

    if uri == RESOURCES[0]["uri"]:
        tenant = TenantRepository(db).find_by_id(caller.tenant_id)
        if tenant is None:
            raise NotFoundException(message="Workspace not found.", code=404)
        return {"tenant_id": str(tenant.id), "name": tenant.name, "plan": tenant.plan.value}

    match = _URI.fullmatch(uri)
    if match is None:
        raise NotFoundException(message="Unknown resource.", code=404)
    kind, item_id = match.group(1).lower(), match.group(2)
    if kind == "knowledge/document":
        document: dict[str, Any] = TOOLS["get_document"].handler(
            db, caller, {"document_id": item_id, "max_chunks": 200}
        )
        return document

    entity_id = uuid.UUID(item_id)
    entity = GraphEntityRepository(db).get(tenant_id=caller.tenant_id, entity_id=entity_id)
    if entity is None:
        raise NotFoundException(message="Entity not found.", code=404)
    neighbours = GraphTraversalService(db).find_neighbors(
        tenant_id=caller.tenant_id, entity_id=entity_id, limit=20
    )
    return {
        "id": item_id,
        "name": entity.name,
        "type": entity.entity_type.value,
        "description": entity.description,
        "neighbours": [{"id": str(n.id), "name": n.name} for n in neighbours],
    }


__all__ = ["RESOURCES", "RESOURCE_TEMPLATES", "read_resource"]
