"""Database access for the knowledge graph.

Every query is scoped by ``tenant_id``: a row of another tenant is "not found".
The caller commits, but a failed insert or update rolls the session back.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.core.database import is_duplicate
from src.knowledge_graph.domain.entities import GraphEntity, GraphRelationship
from src.knowledge_graph.domain.value_objects import (
    EntityType,
    RelationshipType,
)
from src.knowledge_graph.infrastructure.models import (
    KGEntityModel,
    KGRelationModel,
)
from src.shared.exceptions import ConflictException


def _as_utc(value: datetime) -> datetime:
    """Put UTC back on a datetime; SQLite drops the time zone."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _entity_to_model(entity: GraphEntity) -> KGEntityModel:
    return KGEntityModel(
        id=entity.id,
        tenant_id=entity.tenant_id,
        name=entity.name,
        entity_type=entity.entity_type.value,
        description=entity.description,
        properties=entity.properties,
        canonical_id=None,
        source_chunk_id=entity.source_chunk_id,
        created_at=entity.created_at,
        updated_at=entity.updated_at,
    )


def _model_to_entity(model: KGEntityModel) -> GraphEntity:
    return GraphEntity.from_persistence(
        id=model.id,
        tenant_id=model.tenant_id,
        name=model.name,
        entity_type=model.entity_type,
        description=model.description,
        properties=model.properties or {},
        created_at=_as_utc(model.created_at),
        updated_at=_as_utc(model.updated_at),
        source_chunk_id=model.source_chunk_id,
        canonical_id=model.canonical_id,
    )


def _relation_to_model(rel: GraphRelationship) -> KGRelationModel:
    return KGRelationModel(
        id=rel.id,
        tenant_id=rel.tenant_id,
        source_entity_id=rel.source_entity_id,
        target_entity_id=rel.target_entity_id,
        relationship_type=rel.relationship_type.value,
        properties=rel.properties,
        confidence=rel.confidence,
        source_chunk_id=rel.source_chunk_id,
        created_at=rel.created_at,
    )


def _model_to_relation(model: KGRelationModel) -> GraphRelationship:
    return GraphRelationship.from_persistence(
        id=model.id,
        tenant_id=model.tenant_id,
        source_entity_id=model.source_entity_id,
        target_entity_id=model.target_entity_id,
        relationship_type=model.relationship_type,
        properties=model.properties or {},
        confidence=model.confidence,
        source_chunk_id=model.source_chunk_id,
        created_at=_as_utc(model.created_at),
    )


class GraphEntityRepository:
    """The ``kg_entities`` table, one tenant at a time."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def create(self, entity: GraphEntity) -> GraphEntity:
        """Insert an entity.

        Raises ``ConflictException`` when the tenant already has one with this
        name and type.
        """
        model = _entity_to_model(entity)
        try:
            self._db.add(model)
            self._db.flush()
        except IntegrityError as exc:
            self._db.rollback()
            if is_duplicate(exc):
                raise ConflictException(
                    message="an entity with this name and type already exists for this tenant",
                    code=409,
                    data={
                        "field": "name",
                        "tenant_id": str(entity.tenant_id),
                        "name": entity.name,
                        "entity_type": entity.entity_type.value,
                    },
                ) from exc
            raise
        return _model_to_entity(model)

    def get(
        self, *, tenant_id: uuid.UUID, entity_id: uuid.UUID
    ) -> GraphEntity | None:
        stmt = select(KGEntityModel).where(
            KGEntityModel.id == entity_id,
            KGEntityModel.tenant_id == tenant_id,
        )
        model = self._db.execute(stmt).scalar_one_or_none()
        return _model_to_entity(model) if model else None

    def get_many(
        self, *, tenant_id: uuid.UUID, entity_ids: Sequence[uuid.UUID]
    ) -> list[GraphEntity]:
        """Return the entities that exist, in the order of ``entity_ids``."""
        stmt = select(KGEntityModel).where(
            KGEntityModel.tenant_id == tenant_id, KGEntityModel.id.in_(entity_ids)
        )
        found = {m.id: _model_to_entity(m) for m in self._db.execute(stmt).scalars()}
        return [found[i] for i in entity_ids if i in found]

    def get_by_name(
        self,
        *,
        tenant_id: uuid.UUID,
        name: str,
        entity_type: EntityType | str | None = None,
    ) -> GraphEntity | None:
        """Find an entity by its exact name. Without a type, any type matches."""
        stmt = select(KGEntityModel).where(
            KGEntityModel.tenant_id == tenant_id,
            KGEntityModel.name == name,
        )
        if entity_type is not None:
            value = (
                entity_type.value
                if isinstance(entity_type, EntityType)
                else entity_type
            )
            stmt = stmt.where(KGEntityModel.entity_type == value)
        model = self._db.execute(stmt).scalar_one_or_none()
        return _model_to_entity(model) if model else None

    def search(
        self,
        *,
        tenant_id: uuid.UUID,
        query: str | None = None,
        entity_type: EntityType | str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Sequence[GraphEntity]:
        """List entities by name; ``query`` matches any part of it, in any case."""
        if limit <= 0:
            return ()
        stmt = (
            select(KGEntityModel)
            .where(KGEntityModel.tenant_id == tenant_id)
            .order_by(KGEntityModel.name.asc())
            .limit(limit)
            .offset(max(offset, 0))
        )
        if query:
            stmt = stmt.where(KGEntityModel.name.icontains(query, autoescape=True))
        if entity_type is not None:
            value = (
                entity_type.value
                if isinstance(entity_type, EntityType)
                else entity_type
            )
            stmt = stmt.where(KGEntityModel.entity_type == value)
        models = self._db.execute(stmt).scalars().all()
        return [_model_to_entity(m) for m in models]

    def count(
        self,
        *,
        tenant_id: uuid.UUID,
        query: str | None = None,
        entity_type: EntityType | str | None = None,
    ) -> int:
        """Count entities, with the filters of ``search``."""
        from sqlalchemy import func

        stmt = select(func.count()).select_from(KGEntityModel).where(
            KGEntityModel.tenant_id == tenant_id,
        )
        if query:
            stmt = stmt.where(KGEntityModel.name.icontains(query, autoescape=True))
        if entity_type is not None:
            value = (
                entity_type.value
                if isinstance(entity_type, EntityType)
                else entity_type
            )
            stmt = stmt.where(KGEntityModel.entity_type == value)
        return int(self._db.execute(stmt).scalar_one())


class GraphRelationshipRepository:
    """The ``kg_relations`` table, one tenant at a time."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def create(self, relationship: GraphRelationship) -> GraphRelationship:
        """Insert a relationship.

        Raises ``ConflictException`` when it already exists. The caller checks
        that both entities belong to the tenant.
        """
        model = _relation_to_model(relationship)
        try:
            self._db.add(model)
            self._db.flush()
        except IntegrityError as exc:
            self._db.rollback()
            if is_duplicate(exc):
                raise ConflictException(
                    message="this relationship already exists for this tenant",
                    code=409,
                    data={
                        "source_entity_id": str(relationship.source_entity_id),
                        "target_entity_id": str(relationship.target_entity_id),
                        "relationship_type": relationship.relationship_type.value,
                    },
                ) from exc
            raise
        return _model_to_relation(model)

    def get(
        self, *, tenant_id: uuid.UUID, relationship_id: uuid.UUID
    ) -> GraphRelationship | None:
        stmt = select(KGRelationModel).where(
            KGRelationModel.id == relationship_id,
            KGRelationModel.tenant_id == tenant_id,
        )
        model = self._db.execute(stmt).scalar_one_or_none()
        return _model_to_relation(model) if model else None

    def list_for_entity(
        self,
        *,
        tenant_id: uuid.UUID,
        entity_id: uuid.UUID,
        direction: str = "both",
        relationship_type: RelationshipType | None = None,
        limit: int = 200,
    ) -> Sequence[GraphRelationship]:
        """List an entity's relationships, the most confident first.

        ``direction`` is "outgoing", "incoming" or "both".
        """
        if limit <= 0:
            return ()
        if direction == "outgoing":
            where_clause = KGRelationModel.source_entity_id == entity_id
        elif direction == "incoming":
            where_clause = KGRelationModel.target_entity_id == entity_id
        else:
            where_clause = (
                (KGRelationModel.source_entity_id == entity_id)
                | (KGRelationModel.target_entity_id == entity_id)
            )
        stmt = (
            select(KGRelationModel)
            .where(
                KGRelationModel.tenant_id == tenant_id,
                where_clause,
            )
            .order_by(KGRelationModel.confidence.desc())
            .limit(limit)
        )
        if relationship_type is not None:
            stmt = stmt.where(
                KGRelationModel.relationship_type == relationship_type.value
            )
        models = self._db.execute(stmt).scalars().all()
        return [_model_to_relation(m) for m in models]


__all__ = [
    "GraphEntityRepository",
    "GraphRelationshipRepository",
]
