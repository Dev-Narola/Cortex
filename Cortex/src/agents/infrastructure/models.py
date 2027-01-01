"""Table of agents. The column types also work on SQLite, which the tests use."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    Index,
    String,
    text,
)
from sqlalchemy import Uuid as SAUuid
from sqlalchemy.orm import Mapped, mapped_column

from src.core.database import Base


class AgentModel(Base):
    """One agent of a tenant."""

    __tablename__ = "agents"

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
    description: Mapped[str] = mapped_column(
        String(2000), nullable=False, default=""
    )
    system_prompt: Mapped[str] = mapped_column(String, nullable=False)
    model: Mapped[str] = mapped_column(String(255), nullable=False)

    # A plain string, so a new ``AgentStatus`` needs no migration.
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="active", index=True
    )

    # ``AgentConfiguration.to_dict``.
    configuration: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)

    # Set when the agent is archived. The row stays for the run history.
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        # The name of an archived agent can be used again.
        Index(
            "uq_agents_tenant_id_name",
            "tenant_id",
            "name",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
            sqlite_where=text("deleted_at IS NULL"),
        ),
        # Lists a tenant's live agents.
        Index("ix_agents_tenant_id_deleted_at", "tenant_id", "deleted_at"),
    )


__all__ = ["AgentModel"]
