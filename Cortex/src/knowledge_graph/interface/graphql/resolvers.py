"""Knowledge graph resolvers: authenticated, tenant-scoped, read-only."""

from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import Callable

import strawberry
from fastapi import Depends
from sqlalchemy.orm import Session
from strawberry.fastapi import BaseContext
from strawberry.types import Info

from src.core.database import get_db
from src.core.dependencies import _bearer_token, _resolve_jwt_user
from src.knowledge_graph.application.query.traversal import (
    GraphSearchService,
    GraphTraversalService,
)
from src.knowledge_graph.domain.entities import GraphEntity, GraphRelationship
from src.knowledge_graph.domain.value_objects import EntityType, RelationshipType
from src.knowledge_graph.infrastructure.repositories import GraphEntityRepository


class KGGraphQLContext(BaseContext):
    def __init__(self, db: Session) -> None:
        super().__init__()
        self.db = db
        # GraphQL resolves sibling fields at the same time; a Session serves
        # one thread at a time.
        self.lock = asyncio.Lock()


async def _get_kg_context(db: Session = Depends(get_db)) -> KGGraphQLContext:
    return KGGraphQLContext(db=db)


async def _read[T](info: Info, query: Callable[[Session, uuid.UUID], T]) -> T:
    """Authenticate, then run ``query(db, tenant_id)`` off the event loop."""
    context = info.context

    def work() -> T:
        token = _bearer_token(context.request.headers.get("Authorization"))
        _, tenant = _resolve_jwt_user(token, context.db)
        return query(context.db, tenant.id)

    async with context.lock:
        return await asyncio.to_thread(work)


def _clamp(limit: int) -> int:
    return max(1, min(limit, 200))


@strawberry.type
class GraphEntityGraphQL:
    id: uuid.UUID
    tenant_id: uuid.UUID
    name: str
    entity_type: str
    description: str
    properties_json: str
    created_at: str
    updated_at: str

    @classmethod
    def from_domain(cls, entity: GraphEntity) -> GraphEntityGraphQL:
        return cls(
            id=entity.id,
            tenant_id=entity.tenant_id,
            name=entity.name,
            entity_type=entity.entity_type.value if hasattr(entity.entity_type, "value") else str(entity.entity_type),
            description=entity.description,
            properties_json=json.dumps(entity.properties or {}),
            created_at=entity.created_at.isoformat(),
            updated_at=entity.updated_at.isoformat(),
        )


@strawberry.type
class RelationshipGraphQL:
    id: uuid.UUID
    tenant_id: uuid.UUID
    source_entity_id: uuid.UUID
    target_entity_id: uuid.UUID
    relationship_type: str
    confidence: float
    properties_json: str
    created_at: str

    @classmethod
    def from_domain(cls, rel: GraphRelationship) -> RelationshipGraphQL:
        return cls(
            id=rel.id,
            tenant_id=rel.tenant_id,
            source_entity_id=rel.source_entity_id,
            target_entity_id=rel.target_entity_id,
            relationship_type=rel.relationship_type.value if hasattr(rel.relationship_type, "value") else str(rel.relationship_type),
            confidence=rel.confidence,
            properties_json=json.dumps(rel.properties or {}),
            created_at=rel.created_at.isoformat(),
        )


@strawberry.type
class GraphPathGraphQL:
    nodes: list[GraphEntityGraphQL]
    relationships: list[RelationshipGraphQL]
    depth: int


async def resolve_entity(info: Info, id: uuid.UUID) -> GraphEntityGraphQL | None:
    entity = await _read(
        info, lambda db, tenant: GraphEntityRepository(db).get(tenant_id=tenant, entity_id=id)
    )
    return GraphEntityGraphQL.from_domain(entity) if entity else None


async def resolve_entities(
    info: Info,
    query: str | None = None,
    entity_type: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[GraphEntityGraphQL]:
    entities = await _read(
        info,
        lambda db, tenant: GraphSearchService(db).search_entities(
            tenant_id=tenant,
            query=query,
            entity_type=EntityType(entity_type) if entity_type else None,
            limit=_clamp(limit),
            offset=max(0, offset),
        ),
    )
    return [GraphEntityGraphQL.from_domain(e) for e in entities]


async def resolve_relationships(
    info: Info,
    entity_id: uuid.UUID | None = None,
    type: str | None = None,
    limit: int = 50,
) -> list[RelationshipGraphQL]:
    relationships = await _read(
        info,
        lambda db, tenant: GraphSearchService(db).search_relationships(
            tenant_id=tenant,
            entity_id=entity_id,
            relationship_type=RelationshipType(type) if type else None,
            limit=_clamp(limit),
        ),
    )
    return [RelationshipGraphQL.from_domain(r) for r in relationships]


async def resolve_neighbors(
    info: Info,
    id: uuid.UUID,
    direction: str = "both",
    type: str | None = None,
    limit: int = 50,
) -> list[GraphEntityGraphQL]:
    neighbors = await _read(
        info,
        lambda db, tenant: GraphTraversalService(db).find_neighbors(
            tenant_id=tenant,
            entity_id=id,
            direction=direction,
            relationship_type=RelationshipType(type) if type else None,
            limit=_clamp(limit),
        ),
    )
    return [GraphEntityGraphQL.from_domain(n) for n in neighbors]


async def resolve_path(
    info: Info,
    source_id: uuid.UUID,
    target_id: uuid.UUID,
    max_depth: int = 3,
) -> GraphPathGraphQL | None:
    path = await _read(
        info,
        lambda db, tenant: GraphTraversalService(db).find_shortest_path(
            tenant_id=tenant, source_id=source_id, target_id=target_id, max_depth=max_depth
        ),
    )
    if not path:
        return None
    return GraphPathGraphQL(
        nodes=[GraphEntityGraphQL.from_domain(n) for n in path.nodes],
        relationships=[RelationshipGraphQL.from_domain(r) for r in path.relationships],
        depth=path.depth,
    )


async def resolve_related_entities(
    info: Info,
    id: uuid.UUID,
    depth: int = 2,
    limit: int = 50,
) -> list[GraphEntityGraphQL]:
    entities = await _read(
        info,
        lambda db, tenant: GraphTraversalService(db).find_related_entities(
            tenant_id=tenant, entity_id=id, max_depth=depth, limit=_clamp(limit)
        ),
    )
    return [GraphEntityGraphQL.from_domain(e) for e in entities]
