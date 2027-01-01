"""Table of agent runs."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy import Uuid as SAUuid
from sqlalchemy.orm import Mapped, mapped_column

from src.core.database import Base


class AgentRunModel(Base):
    """One run, with its whole transcript in ``steps``."""

    __tablename__ = "agent_runs"

    id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    agent_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("agents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # Not a foreign key, so the history stays when the user is removed.
    user_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True), nullable=False, index=True
    )

    input: Mapped[str] = mapped_column(Text, nullable=False)
    # Empty unless the run completed.
    output: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="started", index=True
    )
    # ``AgentStep.to_dict``, one entry per step.
    steps: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    # Over all model calls of the run.
    total_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        # Lists a tenant's recent runs.
        Index("ix_agent_runs_tenant_id_started_at", "tenant_id", "started_at"),
        # Finds a run that is still going, before an agent is deleted.
        Index("ix_agent_runs_agent_id_status", "agent_id", "status"),
    )


__all__ = ["AgentRunModel"]
