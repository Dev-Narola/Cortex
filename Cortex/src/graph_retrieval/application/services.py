"""Knowledge graph facts for an agent's prompt."""

from __future__ import annotations

import re
import uuid

from sqlalchemy.orm import Session

from src.knowledge_graph.application.query.traversal import GraphSearchService
from src.knowledge_graph.domain.entities import GraphEntity
from src.knowledge_graph.infrastructure.repositories import GraphEntityRepository

# One query per word: a long message must not hold up the run.
_MAX_WORDS = 20


class GraphRetrievalService:
    def __init__(self, db: Session) -> None:
        self._search = GraphSearchService(db)
        self._entities = GraphEntityRepository(db)

    def find_entities(
        self, *, tenant_id: uuid.UUID, query: str, limit: int = 5
    ) -> list[GraphEntity]:
        """Entities named like the whole query, then like each of its words."""
        found: dict[uuid.UUID, GraphEntity] = {}
        words = dict.fromkeys(w for w in re.findall(r"[\w\-]+", query) if len(w) > 2)
        for text in [query.strip(), *list(words)[:_MAX_WORDS]]:
            if not text or len(found) >= limit:
                continue
            for entity in self._search.search_entities(
                tenant_id=tenant_id, query=text, limit=limit
            ):
                found.setdefault(entity.id, entity)
        return list(found.values())[:limit]

    def facts(self, *, tenant_id: uuid.UUID, query: str, limit: int = 5) -> list[str]:
        """Lines like ``Cortex USES FastAPI (confidence: 0.95)``."""
        entities = self.find_entities(tenant_id=tenant_id, query=query, limit=limit)
        names: dict[uuid.UUID, str | None] = {e.id: e.name for e in entities}

        def name(entity_id: uuid.UUID) -> str | None:
            if entity_id not in names:
                other = self._entities.get(tenant_id=tenant_id, entity_id=entity_id)
                names[entity_id] = other.name if other else None
            return names[entity_id]

        relationships = {
            r.id: r
            for e in entities
            for r in self._search.search_relationships(
                tenant_id=tenant_id, entity_id=e.id, limit=20
            )
        }
        return [
            f"{source} {r.relationship_type.value.upper()} {target} (confidence: {r.confidence:.2f})"
            for r in relationships.values()
            if (source := name(r.source_entity_id)) and (target := name(r.target_entity_id))
        ]


__all__ = ["GraphRetrievalService"]
