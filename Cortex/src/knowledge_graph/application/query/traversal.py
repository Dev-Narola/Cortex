"""Read-only walks and searches over one tenant's knowledge graph."""

from __future__ import annotations

import uuid
from collections import deque
from collections.abc import Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.knowledge_graph.domain.entities import GraphEntity, GraphRelationship
from src.knowledge_graph.domain.value_objects import EntityType, GraphPath, RelationshipType
from src.knowledge_graph.infrastructure.models import KGRelationModel
from src.knowledge_graph.infrastructure.repositories import (
    GraphEntityRepository,
    GraphRelationshipRepository,
)
from src.shared.exceptions import NotFoundException, ValidationException


class GraphTraversalService:
    """Walks the graph from an entity."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._entity_repo = GraphEntityRepository(db)
        self._rel_repo = GraphRelationshipRepository(db)

    def find_neighbors(
        self,
        *,
        tenant_id: uuid.UUID,
        entity_id: uuid.UUID,
        direction: str = "both",
        relationship_type: RelationshipType | str | None = None,
        limit: int = 50,
    ) -> list[GraphEntity]:
        """Return the entities one step away; an unknown type name means any type."""
        if not isinstance(tenant_id, uuid.UUID) or not isinstance(entity_id, uuid.UUID):
            raise ValidationException(
                message="tenant_id and entity_id must be valid UUIDs",
                code=400,
                data={"field": "id"},
            )

        start_entity = self._entity_repo.get(tenant_id=tenant_id, entity_id=entity_id)
        if start_entity is None:
            raise NotFoundException(
                message=f"entity '{entity_id}' not found",
                code=404,
                data={"entity_id": str(entity_id)},
            )

        if isinstance(relationship_type, str):
            try:
                relationship_type = RelationshipType(relationship_type)
            except ValueError:
                relationship_type = None

        rels = self._rel_repo.list_for_entity(
            tenant_id=tenant_id,
            entity_id=entity_id,
            direction=direction,
            relationship_type=relationship_type,
            limit=limit * 2,
        )

        neighbor_ids: list[uuid.UUID] = []
        for rel in rels:
            if rel.source_entity_id == entity_id:
                neighbor_ids.append(rel.target_entity_id)
            else:
                neighbor_ids.append(rel.source_entity_id)

        unique_ids = list(dict.fromkeys(neighbor_ids))[:limit]

        return self._entity_repo.get_many(tenant_id=tenant_id, entity_ids=unique_ids)

    def find_shortest_path(
        self,
        *,
        tenant_id: uuid.UUID,
        source_id: uuid.UUID,
        target_id: uuid.UUID,
        max_depth: int = 3,
    ) -> GraphPath | None:
        """Return a shortest path, ignoring edge direction, or ``None``.

        ``max_depth`` is limited to 1-5, and only the 100 most confident edges
        of each entity are followed.
        """
        if not isinstance(tenant_id, uuid.UUID) or not isinstance(source_id, uuid.UUID) or not isinstance(target_id, uuid.UUID):
            raise ValidationException(
                message="IDs must be valid UUIDs",
                code=400,
                data={"field": "id"},
            )

        source_node = self._entity_repo.get(tenant_id=tenant_id, entity_id=source_id)
        target_node = self._entity_repo.get(tenant_id=tenant_id, entity_id=target_id)
        if source_node is None or target_node is None:
            return None

        if source_id == target_id:
            return GraphPath(nodes=(source_node,), relationships=(), depth=0)

        max_depth = max(1, min(max_depth, 5))

        # Each item: the entity, the entity ids up to it, the relationships up to it.
        queue: deque[tuple[uuid.UUID, list[uuid.UUID], list[GraphRelationship]]] = deque(
            [(source_id, [source_id], [])]
        )
        visited: set[uuid.UUID] = {source_id}

        while queue:
            curr_id, path_node_ids, path_rels = queue.popleft()
            if len(path_rels) >= max_depth:
                continue

            rels = self._rel_repo.list_for_entity(
                tenant_id=tenant_id,
                entity_id=curr_id,
                direction="both",
                limit=100,
            )

            for rel in rels:
                nxt_id = rel.target_entity_id if rel.source_entity_id == curr_id else rel.source_entity_id

                if nxt_id == target_id:
                    final_node_ids = path_node_ids + [target_id]
                    final_rels = path_rels + [rel]
                    nodes_objs = self._entity_repo.get_many(
                        tenant_id=tenant_id, entity_ids=final_node_ids
                    )
                    if len(nodes_objs) == len(final_node_ids):
                        return GraphPath(
                            nodes=tuple(nodes_objs),
                            relationships=tuple(final_rels),
                            depth=len(final_rels),
                        )

                if nxt_id not in visited and len(path_rels) + 1 < max_depth:
                    visited.add(nxt_id)
                    queue.append((nxt_id, path_node_ids + [nxt_id], path_rels + [rel]))

        return None

    def find_related_entities(
        self,
        *,
        tenant_id: uuid.UUID,
        entity_id: uuid.UUID,
        max_depth: int = 2,
        limit: int = 100,
    ) -> list[GraphEntity]:
        """Return the entities within ``max_depth`` steps (1-4), nearest first."""
        if not isinstance(tenant_id, uuid.UUID) or not isinstance(entity_id, uuid.UUID):
            raise ValidationException(
                message="IDs must be valid UUIDs",
                code=400,
                data={"field": "id"},
            )

        start_entity = self._entity_repo.get(tenant_id=tenant_id, entity_id=entity_id)
        if start_entity is None:
            raise NotFoundException(
                message=f"entity '{entity_id}' not found",
                code=404,
                data={"entity_id": str(entity_id)},
            )

        max_depth = max(1, min(max_depth, 4))
        visited: set[uuid.UUID] = {entity_id}
        queue: deque[tuple[uuid.UUID, int]] = deque([(entity_id, 0)])
        related_ids: list[uuid.UUID] = []

        while queue and len(related_ids) < limit:
            curr_id, depth = queue.popleft()
            if depth >= max_depth:
                continue

            rels = self._rel_repo.list_for_entity(
                tenant_id=tenant_id, entity_id=curr_id, direction="both", limit=50
            )

            for rel in rels:
                nxt_id = rel.target_entity_id if rel.source_entity_id == curr_id else rel.source_entity_id
                if nxt_id not in visited:
                    visited.add(nxt_id)
                    related_ids.append(nxt_id)
                    if len(related_ids) >= limit:
                        break
                    queue.append((nxt_id, depth + 1))

        return self._entity_repo.get_many(tenant_id=tenant_id, entity_ids=related_ids)


class GraphSearchService:
    """Searches entities and relationships."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._entity_repo = GraphEntityRepository(db)
        self._rel_repo = GraphRelationshipRepository(db)

    def search_entities(
        self,
        *,
        tenant_id: uuid.UUID,
        query: str | None = None,
        entity_type: EntityType | str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Sequence[GraphEntity]:
        """Search entities by a part of the name, by type, or both."""
        return self._entity_repo.search(
            tenant_id=tenant_id,
            query=query,
            entity_type=entity_type,
            limit=limit,
            offset=offset,
        )

    def search_relationships(
        self,
        *,
        tenant_id: uuid.UUID,
        entity_id: uuid.UUID | None = None,
        relationship_type: RelationshipType | str | None = None,
        limit: int = 50,
    ) -> Sequence[GraphRelationship]:
        """List relationships, of one entity or of the whole tenant."""
        if entity_id is not None:
            if isinstance(relationship_type, str):
                try:
                    relationship_type = RelationshipType(relationship_type)
                except ValueError:
                    relationship_type = None
            return self._rel_repo.list_for_entity(
                tenant_id=tenant_id,
                entity_id=entity_id,
                relationship_type=relationship_type,
                limit=limit,
            )

        stmt = (
            select(KGRelationModel)
            .where(KGRelationModel.tenant_id == tenant_id)
            .order_by(KGRelationModel.created_at.desc())
            .limit(limit)
        )
        if relationship_type is not None:
            value = relationship_type.value if isinstance(relationship_type, RelationshipType) else relationship_type
            stmt = stmt.where(KGRelationModel.relationship_type == value)

        models = self._db.execute(stmt).scalars().all()
        from src.knowledge_graph.infrastructure.repositories import _model_to_relation
        return [_model_to_relation(m) for m in models]

    def search_graph(
        self,
        *,
        tenant_id: uuid.UUID,
        query: str,
        entity_type: EntityType | str | None = None,
        limit: int = 50,
    ) -> dict[str, Any]:
        """Return the matching entities and up to 20 relationships of each."""
        entities = self.search_entities(
            tenant_id=tenant_id,
            query=query,
            entity_type=entity_type,
            limit=limit,
        )

        all_rels: list[GraphRelationship] = []
        seen_rel_ids: set[uuid.UUID] = set()

        for ent in entities:
            rels = self._rel_repo.list_for_entity(
                tenant_id=tenant_id,
                entity_id=ent.id,
                limit=20,
            )
            for r in rels:
                if r.id not in seen_rel_ids:
                    seen_rel_ids.add(r.id)
                    all_rels.append(r)

        return {
            "entities": list(entities),
            "relationships": all_rels,
        }


__all__ = ["GraphTraversalService", "GraphSearchService"]
