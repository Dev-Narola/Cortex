"""Tables of the knowledge graph: ``kg_entities`` (nodes) and ``kg_relations`` (edges)."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    DateTime,
    Float,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
)
from sqlalchemy import Uuid as SAUuid
from sqlalchemy.orm import Mapped, mapped_column

from src.core.database import Base


class KGEntityModel(Base):
    """One entity of a tenant."""

    __tablename__ = "kg_entities"

    id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    # A plain string, so a new ``EntityType`` needs no migration.
    entity_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    description: Mapped[str] = mapped_column(
        String(2000), nullable=False, default=""
    )
    properties: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)

    # For a duplicate: the id of the main row. Nothing sets it today.
    canonical_id: Mapped[uuid.UUID | None] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("kg_entities.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    # SET NULL: an entity stays when its document is deleted.
    source_chunk_id: Mapped[uuid.UUID | None] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("document_chunks.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "name",
            "entity_type",
            name="uq_kg_entities_tenant_name_type",
        ),
    )


class KGRelationModel(Base):
    """One directed relationship between two entities."""

    __tablename__ = "kg_relations"

    id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # CASCADE: an edge means nothing without both of its entities.
    source_entity_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("kg_entities.id", ondelete="CASCADE"),
        nullable=False,
    )
    target_entity_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("kg_entities.id", ondelete="CASCADE"),
        nullable=False,
    )
    # A plain string, so a new ``RelationshipType`` needs no migration.
    relationship_type: Mapped[str] = mapped_column(
        String(32), nullable=False, index=True
    )

    properties: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    # How sure the model is that this edge exists, from 0 to 1.
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)

    source_chunk_id: Mapped[uuid.UUID | None] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("document_chunks.id", ondelete="SET NULL"),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        UniqueConstraint(
            "source_entity_id",
            "target_entity_id",
            "relationship_type",
            name="uq_kg_relations_edge",
        ),
        # Edges by their source use the constraint above; these are for edges by
        # their target, and for SET NULL when a chunk is deleted.
        Index("ix_kg_relations_target_entity_id", "target_entity_id"),
        Index("ix_kg_relations_source_chunk_id", "source_chunk_id"),
    )


__all__ = ["KGEntityModel", "KGRelationModel"]
