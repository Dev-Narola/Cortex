"""Database access for agents.

Every read and change is scoped by ``tenant_id``. An archived agent keeps its
row (``deleted_at`` is set), so its runs still point at something. The caller
commits, but a failed insert or update rolls the session back.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.agents.domain.entities import Agent, AgentStatus
from src.agents.domain.exceptions import AgentNotFound
from src.agents.infrastructure.models import AgentModel
from src.core.database import is_duplicate, rows_changed
from src.shared.exceptions import ConflictException


def _as_utc(value: datetime) -> datetime:
    """Put UTC back on a datetime; SQLite drops the time zone."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _model_to_entity(model: AgentModel) -> Agent:
    return Agent.from_persistence(
        id=model.id,
        tenant_id=model.tenant_id,
        name=model.name,
        description=model.description,
        system_prompt=model.system_prompt,
        model=model.model,
        status=model.status,
        configuration=model.configuration or {},
        created_at=_as_utc(model.created_at),
        updated_at=_as_utc(model.updated_at),
    )


def _entity_to_model(agent: Agent) -> AgentModel:
    return AgentModel(
        id=agent.id,
        tenant_id=agent.tenant_id,
        name=agent.name,
        description=agent.description,
        system_prompt=agent.system_prompt,
        model=agent.model,
        status=agent.status.value,
        configuration=agent.configuration.to_dict(),
        created_at=agent.created_at,
        updated_at=agent.updated_at,
    )


def _name_taken(agent: Agent) -> ConflictException:
    return ConflictException(
        message="agent name already exists for this tenant",
        code=409,
        data={"field": "name", "tenant_id": str(agent.tenant_id), "name": agent.name},
    )


class AgentRepository:
    """The ``agents`` table, one tenant at a time."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def create(self, agent: Agent) -> Agent:
        """Insert an agent; ``ConflictException`` when the tenant already uses the name."""
        model = _entity_to_model(agent)
        try:
            self._db.add(model)
            self._db.flush()
        except IntegrityError as exc:
            self._db.rollback()
            if is_duplicate(exc):
                raise _name_taken(agent) from exc
            raise
        return _model_to_entity(model)

    def update(self, agent: Agent) -> Agent:
        """Store a changed agent.

        Raises ``ConflictException`` when another agent has the name, and
        ``AgentNotFound`` when this one was archived after it was read.
        """
        stmt = (
            update(AgentModel)
            .where(
                AgentModel.id == agent.id,
                AgentModel.tenant_id == agent.tenant_id,
                AgentModel.deleted_at.is_(None),
            )
            .values(
                name=agent.name,
                description=agent.description,
                system_prompt=agent.system_prompt,
                model=agent.model,
                status=agent.status.value,
                configuration=agent.configuration.to_dict(),
                updated_at=agent.updated_at,
            )
        )
        try:
            found = rows_changed(self._db, stmt) > 0
        except IntegrityError as exc:
            self._db.rollback()
            if is_duplicate(exc):
                raise _name_taken(agent) from exc
            raise
        if not found:
            self._db.rollback()
            raise AgentNotFound(
                message="agent not found",
                code=404,
                data={"agent_id": str(agent.id), "tenant_id": str(agent.tenant_id)},
            )
        self._db.flush()
        return agent

    def delete(self, *, tenant_id: uuid.UUID, agent_id: uuid.UUID) -> bool:
        """Archive an agent. Returns ``False`` when the tenant has no such live agent."""
        now = datetime.now(UTC)
        stmt = (
            update(AgentModel)
            .where(
                AgentModel.id == agent_id,
                AgentModel.tenant_id == tenant_id,
                AgentModel.deleted_at.is_(None),
            )
            .values(deleted_at=now, updated_at=now, status=AgentStatus.ARCHIVED.value)
        )
        changed = rows_changed(self._db, stmt) > 0
        self._db.flush()
        return changed

    def get(self, *, tenant_id: uuid.UUID, agent_id: uuid.UUID) -> Agent | None:
        """Find one agent that is not archived."""
        stmt = select(AgentModel).where(
            AgentModel.id == agent_id,
            AgentModel.tenant_id == tenant_id,
            AgentModel.deleted_at.is_(None),
        )
        model = self._db.execute(stmt).scalar_one_or_none()
        if model is None:
            return None
        return _model_to_entity(model)

    def list(
        self,
        *,
        tenant_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
        status: AgentStatus | None = None,
    ) -> Sequence[Agent]:
        """List the agents that are not archived, newest first."""
        if limit <= 0:
            return ()
        stmt = (
            select(AgentModel)
            .where(AgentModel.tenant_id == tenant_id, AgentModel.deleted_at.is_(None))
            .order_by(AgentModel.created_at.desc())
            .limit(limit)
            .offset(max(offset, 0))
        )
        if status is not None:
            stmt = stmt.where(AgentModel.status == status.value)
        models = self._db.execute(stmt).scalars().all()
        return [_model_to_entity(m) for m in models]

    def count(
        self,
        *,
        tenant_id: uuid.UUID,
        status: AgentStatus | None = None,
    ) -> int:
        """Count agents, with the filters of ``list``."""
        from sqlalchemy import func

        stmt = select(func.count()).select_from(AgentModel).where(
            AgentModel.tenant_id == tenant_id, AgentModel.deleted_at.is_(None)
        )
        if status is not None:
            stmt = stmt.where(AgentModel.status == status.value)
        return int(self._db.execute(stmt).scalar_one())


__all__ = ["AgentRepository"]
