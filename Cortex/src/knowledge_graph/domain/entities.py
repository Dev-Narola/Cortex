"""The two parts of the knowledge graph: entities (nodes) and relationships (edges).

``create`` validates input. ``from_persistence`` trusts the stored row. Both
objects always carry a tenant id.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Self

from src.knowledge_graph.domain.value_objects import EntityType, RelationshipType
from src.shared.exceptions import ValidationException


@dataclass(frozen=True, slots=True)
class GraphEntity:
    """A node: one real-world thing in a tenant's knowledge graph."""

    id: uuid.UUID
    tenant_id: uuid.UUID

    created_at: datetime
    updated_at: datetime

    # Unique per tenant and type.
    name: str
    entity_type: EntityType
    description: str = ""
    # Any keys, as long as the values can be stored as JSON.
    properties: dict[str, Any] = field(default_factory=dict)
    # The chunk this entity came from; ``None`` once that chunk is deleted.
    source_chunk_id: uuid.UUID | None = None
    # Set when this row is a duplicate: the id of the main row.
    canonical_id: uuid.UUID | None = None

    @classmethod
    def create(
        cls,
        *,
        tenant_id: uuid.UUID,
        name: str,
        entity_type: EntityType | str,
        description: str = "",
        properties: dict[str, Any] | None = None,
        now: datetime | None = None,
    ) -> Self:
        """Validate and create an entity; bad input raises ``ValidationException``."""
        if not isinstance(name, str) or not name.strip():
            raise ValidationException(
                message="entity name is required",
                code=400,
                data={"field": "name"},
            )
        name = name.strip()
        if len(name) > 255:
            raise ValidationException(
                message="entity name is too long (max 255 characters)",
                code=400,
                data={"field": "name", "constraint": "len(name) <= 255"},
            )

        if isinstance(entity_type, str):
            try:
                entity_type = EntityType(entity_type)
            except ValueError as exc:
                raise ValidationException(
                    message=f"unknown entity_type '{entity_type}'",
                    code=400,
                    data={
                        "field": "entity_type",
                        "value": str(entity_type),
                        "allowed": [t.value for t in EntityType],
                    },
                ) from exc

        if properties is None:
            properties = {}
        if not isinstance(properties, dict):
            raise ValidationException(
                message="properties must be a dict",
                code=400,
                data={"field": "properties"},
            )
        # No ``default=str`` here: it would let any object through as text.
        try:
            json.dumps(properties)
        except (TypeError, ValueError) as exc:
            raise ValidationException(
                message="properties must be JSON-serialisable",
                code=400,
                data={"field": "properties", "error": str(exc)},
            ) from exc

        if not isinstance(tenant_id, uuid.UUID):
            raise ValidationException(
                message="entity must belong to a tenant",
                code=400,
                data={"field": "tenant_id"},
            )

        now = now or datetime.now(UTC)
        return cls(
            id=uuid.uuid4(),
            tenant_id=tenant_id,
            name=name,
            entity_type=entity_type,
            description=description.strip(),
            properties=properties,
            created_at=now,
            updated_at=now,
        )

    @classmethod
    def from_persistence(
        cls,
        *,
        id: uuid.UUID,
        tenant_id: uuid.UUID,
        name: str,
        entity_type: str | EntityType,
        description: str,
        properties: dict[str, Any],
        created_at: datetime,
        updated_at: datetime,
        source_chunk_id: uuid.UUID | None = None,
        canonical_id: uuid.UUID | None = None,
    ) -> Self:
        """Rebuild an entity from its stored row, without validation."""
        if isinstance(entity_type, str):
            entity_type = EntityType(entity_type)
        return cls(
            id=id,
            tenant_id=tenant_id,
            name=name,
            entity_type=entity_type,
            description=description,
            properties=properties,
            created_at=created_at,
            updated_at=updated_at,
            source_chunk_id=source_chunk_id,
            canonical_id=canonical_id,
        )


@dataclass(frozen=True, slots=True)
class GraphRelationship:
    """A directed, typed edge between two entities.

    It has its own ``tenant_id``, so a tenant's edges can be listed without a
    join to the entities.
    """

    id: uuid.UUID
    tenant_id: uuid.UUID

    created_at: datetime

    # The caller checks that both entities belong to this tenant.
    source_entity_id: uuid.UUID
    target_entity_id: uuid.UUID
    relationship_type: RelationshipType
    # Any keys, as long as the values can be stored as JSON.
    properties: dict[str, Any] = field(default_factory=dict)
    # How sure the model is that this edge exists, from 0 to 1.
    confidence: float = 1.0
    # The chunk the edge was read from; None once that chunk is gone.
    source_chunk_id: uuid.UUID | None = None

    @classmethod
    def create(
        cls,
        *,
        tenant_id: uuid.UUID,
        source_entity_id: uuid.UUID,
        target_entity_id: uuid.UUID,
        relationship_type: RelationshipType | str,
        properties: dict[str, Any] | None = None,
        confidence: float = 1.0,
        now: datetime | None = None,
    ) -> Self:
        """Validate and create a relationship; bad input raises ``ValidationException``.

        An entity cannot have a relationship with itself.
        """
        if not isinstance(source_entity_id, uuid.UUID):
            raise ValidationException(
                message="source_entity_id must be a UUID",
                code=400,
                data={"field": "source_entity_id"},
            )
        if not isinstance(target_entity_id, uuid.UUID):
            raise ValidationException(
                message="target_entity_id must be a UUID",
                code=400,
                data={"field": "target_entity_id"},
            )
        if source_entity_id == target_entity_id:
            raise ValidationException(
                message="self-loops are not supported; create a node-level property instead",
                code=400,
                data={
                    "field": "target_entity_id",
                    "reason": "self_loop",
                },
            )

        if not isinstance(tenant_id, uuid.UUID):
            raise ValidationException(
                message="relationship must belong to a tenant",
                code=400,
                data={"field": "tenant_id"},
            )

        if isinstance(relationship_type, str):
            try:
                relationship_type = RelationshipType(relationship_type)
            except ValueError as exc:
                raise ValidationException(
                    message=f"unknown relationship_type '{relationship_type}'",
                    code=400,
                    data={
                        "field": "relationship_type",
                        "value": str(relationship_type),
                        "allowed": [t.value for t in RelationshipType],
                    },
                ) from exc

        try:
            confidence_f = float(confidence)
        except (TypeError, ValueError) as exc:
            raise ValidationException(
                message="confidence must be a number",
                code=400,
                data={"field": "confidence"},
            ) from exc
        if not (0.0 <= confidence_f <= 1.0):
            raise ValidationException(
                message="confidence must be between 0.0 and 1.0",
                code=400,
                data={"field": "confidence", "value": confidence_f},
            )

        if properties is None:
            properties = {}
        if not isinstance(properties, dict):
            raise ValidationException(
                message="properties must be a dict",
                code=400,
                data={"field": "properties"},
            )
        try:
            json.dumps(properties)
        except (TypeError, ValueError) as exc:
            raise ValidationException(
                message="properties must be JSON-serialisable",
                code=400,
                data={"field": "properties", "error": str(exc)},
            ) from exc

        return cls(
            id=uuid.uuid4(),
            tenant_id=tenant_id,
            source_entity_id=source_entity_id,
            target_entity_id=target_entity_id,
            relationship_type=relationship_type,
            properties=properties,
            confidence=confidence_f,
            created_at=now or datetime.now(UTC),
        )

    @classmethod
    def from_persistence(
        cls,
        *,
        id: uuid.UUID,
        tenant_id: uuid.UUID,
        source_entity_id: uuid.UUID,
        target_entity_id: uuid.UUID,
        relationship_type: str | RelationshipType,
        properties: dict[str, Any],
        confidence: float,
        created_at: datetime,
        source_chunk_id: uuid.UUID | None = None,
    ) -> Self:
        if isinstance(relationship_type, str):
            relationship_type = RelationshipType(relationship_type)
        return cls(
            id=id,
            tenant_id=tenant_id,
            source_entity_id=source_entity_id,
            target_entity_id=target_entity_id,
            relationship_type=relationship_type,
            properties=properties,
            confidence=confidence,
            source_chunk_id=source_chunk_id,
            created_at=created_at,
        )


__all__ = ["GraphEntity", "GraphRelationship"]
