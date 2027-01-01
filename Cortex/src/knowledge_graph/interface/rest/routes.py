"""REST API of the knowledge graph."""

from __future__ import annotations

import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from src.core.database import get_db
from src.core.dependencies import get_current_tenant, require_admin
from src.identity.domain.entities import Tenant, User
from src.ingestion.application.services import QueueClient
from src.ingestion.infrastructure.queue import get_arq_queue
from src.ingestion.infrastructure.repositories import DocumentRepository
from src.knowledge_graph.application.query.traversal import (
    GraphSearchService,
    GraphTraversalService,
)
from src.knowledge_graph.domain.value_objects import EntityType, RelationshipType
from src.knowledge_graph.infrastructure.repositories import (
    GraphEntityRepository,
)
from src.shared.exceptions import NotFoundException

router = APIRouter(prefix="/graph", tags=["Knowledge Graph"])


@router.post("/extract/{document_id}", status_code=status.HTTP_202_ACCEPTED)
async def extract_document_graph(
    document_id: uuid.UUID,
    db: Session = Depends(get_db),
    user_tenant: tuple[User, Tenant] = Depends(require_admin),
    queue: QueueClient = Depends(get_arq_queue),
) -> dict[str, str]:
    """Queue a new graph extraction for a document. Admins only."""
    _, tenant = user_tenant
    if DocumentRepository(db).get_by_id(document_id, tenant_id=tenant.id) is None:
        raise NotFoundException(message="Document not found.", code=404)
    await queue.enqueue(
        "graph_extraction_task", document_id=str(document_id), tenant_id=str(tenant.id)
    )
    return {"document_id": str(document_id), "status": "queued"}


@router.get("/entities")
def list_entities(
    query: str | None = None,
    type: EntityType | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    tenant: Tenant = Depends(get_current_tenant),
) -> dict[str, Any]:
    """List entities by name. `query` matches a part of the name."""
    search_svc = GraphSearchService(db)
    entities = search_svc.search_entities(
        tenant_id=tenant.id,
        query=query,
        entity_type=type,
        limit=limit,
        offset=offset,
    )

    entity_repo = GraphEntityRepository(db)
    total = entity_repo.count(tenant_id=tenant.id, query=query, entity_type=type)

    return {
        "items": [
            {
                "id": str(e.id),
                "tenant_id": str(e.tenant_id),
                "name": e.name,
                "entity_type": e.entity_type.value if hasattr(e.entity_type, "value") else str(e.entity_type),
                "description": e.description,
                "properties": e.properties,
                "canonical_id": str(e.canonical_id) if e.canonical_id else None,
                "source_chunk_id": str(e.source_chunk_id) if e.source_chunk_id else None,
                "created_at": e.created_at.isoformat(),
            }
            for e in entities
        ],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/entities/{entity_id}")
def get_entity(
    entity_id: uuid.UUID,
    db: Session = Depends(get_db),
    tenant: Tenant = Depends(get_current_tenant),
) -> dict[str, Any]:
    """Get one entity."""
    repo = GraphEntityRepository(db)
    entity = repo.get(tenant_id=tenant.id, entity_id=entity_id)
    if entity is None:
        raise NotFoundException(
            message=f"entity '{entity_id}' not found",
            code=404,
            data={"entity_id": str(entity_id)},
        )

    return {
        "id": str(entity.id),
        "tenant_id": str(entity.tenant_id),
        "name": entity.name,
        "entity_type": entity.entity_type.value if hasattr(entity.entity_type, "value") else str(entity.entity_type),
        "description": entity.description,
        "properties": entity.properties,
        "canonical_id": str(entity.canonical_id) if entity.canonical_id else None,
        "source_chunk_id": str(entity.source_chunk_id) if entity.source_chunk_id else None,
        "created_at": entity.created_at.isoformat(),
        "updated_at": entity.updated_at.isoformat(),
    }


@router.get("/relationships")
def list_relationships(
    entity_id: uuid.UUID | None = None,
    type: RelationshipType | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    tenant: Tenant = Depends(get_current_tenant),
) -> dict[str, Any]:
    """List relationships, of one entity or of the whole workspace."""
    search_svc = GraphSearchService(db)
    rels = search_svc.search_relationships(
        tenant_id=tenant.id,
        entity_id=entity_id,
        relationship_type=type,
        limit=limit,
    )

    return {
        "items": [
            {
                "id": str(r.id),
                "tenant_id": str(r.tenant_id),
                "source_entity_id": str(r.source_entity_id),
                "target_entity_id": str(r.target_entity_id),
                "relationship_type": r.relationship_type.value if hasattr(r.relationship_type, "value") else str(r.relationship_type),
                "confidence": r.confidence,
                "properties": r.properties,
                "source_chunk_id": str(r.source_chunk_id) if r.source_chunk_id else None,
                "created_at": r.created_at.isoformat(),
            }
            for r in rels
        ],
        "limit": limit,
    }


@router.get("/entities/{entity_id}/neighbors")
def get_entity_neighbors(
    entity_id: uuid.UUID,
    direction: Literal["both", "incoming", "outgoing"] = "both",
    type: RelationshipType | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    tenant: Tenant = Depends(get_current_tenant),
) -> dict[str, Any]:
    """List the entities directly connected to an entity."""
    traversal_svc = GraphTraversalService(db)
    neighbors = traversal_svc.find_neighbors(
        tenant_id=tenant.id,
        entity_id=entity_id,
        direction=direction,
        relationship_type=type,
        limit=limit,
    )

    return {
        "entity_id": str(entity_id),
        "neighbors": [
            {
                "id": str(n.id),
                "name": n.name,
                "entity_type": n.entity_type.value if hasattr(n.entity_type, "value") else str(n.entity_type),
                "description": n.description,
                "canonical_id": str(n.canonical_id) if n.canonical_id else None,
                "source_chunk_id": str(n.source_chunk_id) if n.source_chunk_id else None,
            }
            for n in neighbors
        ],
    }


@router.get("/path")
def get_shortest_path(
    source: uuid.UUID,
    target: uuid.UUID,
    max_depth: int = Query(default=3, ge=1, le=5),
    db: Session = Depends(get_db),
    tenant: Tenant = Depends(get_current_tenant),
) -> dict[str, Any]:
    """Find a shortest path between two entities. 404 when there is none within `max_depth`."""
    traversal_svc = GraphTraversalService(db)
    path = traversal_svc.find_shortest_path(
        tenant_id=tenant.id,
        source_id=source,
        target_id=target,
        max_depth=max_depth,
    )

    if not path:
        raise NotFoundException(
            message=f"No path found between {source} and {target}",
            code=404,
            data={"source": str(source), "target": str(target)},
        )

    return path.to_dict()


@router.get("/search")
def search_graph(
    query: str,
    type: EntityType | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    tenant: Tenant = Depends(get_current_tenant),
) -> dict[str, Any]:
    """Search entities by name and return them with their relationships."""
    search_svc = GraphSearchService(db)
    res = search_svc.search_graph(
        tenant_id=tenant.id,
        query=query,
        entity_type=type,
        limit=limit,
    )

    return {
        "query": query,
        "entities": [
            {
                "id": str(e.id),
                "name": e.name,
                "entity_type": e.entity_type.value if hasattr(e.entity_type, "value") else str(e.entity_type),
                "description": e.description,
                "canonical_id": str(e.canonical_id) if e.canonical_id else None,
                "source_chunk_id": str(e.source_chunk_id) if e.source_chunk_id else None,
            }
            for e in res["entities"]
        ],
        "relationships": [
            {
                "id": str(r.id),
                "source_entity_id": str(r.source_entity_id),
                "target_entity_id": str(r.target_entity_id),
                "relationship_type": r.relationship_type.value if hasattr(r.relationship_type, "value") else str(r.relationship_type),
                "confidence": r.confidence,
                "source_chunk_id": str(r.source_chunk_id) if r.source_chunk_id else None,
            }
            for r in res["relationships"]
        ],
    }


__all__ = ["router"]

