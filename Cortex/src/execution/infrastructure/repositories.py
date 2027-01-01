"""Database access for agent runs. The caller commits."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.execution.domain.entities import AgentRun, AgentRunStatus
from src.execution.infrastructure.models import AgentRunModel


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _model_to_entity(model: AgentRunModel) -> AgentRun:
    return AgentRun.from_persistence(
        id=model.id,
        agent_id=model.agent_id,
        tenant_id=model.tenant_id,
        user_id=model.user_id,
        input=model.input,
        output=model.output,
        status=model.status,
        steps=[s for s in (model.steps or []) if isinstance(s, dict)],
        started_at=_as_utc(model.started_at),
        completed_at=(
            _as_utc(model.completed_at) if model.completed_at else None
        ),
        total_tokens=model.total_tokens,
    )


def _entity_to_model(run: AgentRun) -> AgentRunModel:
    return AgentRunModel(
        id=run.id,
        agent_id=run.agent_id,
        tenant_id=run.tenant_id,
        user_id=run.user_id,
        input=run.input,
        output=run.output,
        status=run.status.value,
        steps=[s.to_dict() for s in run.steps],
        total_tokens=run.total_tokens,
        started_at=run.started_at,
        completed_at=run.completed_at,
    )


class ExecutionRepository:
    def __init__(self, db: Session) -> None:
        self._db = db

    def create_run(self, run: AgentRun) -> AgentRun:
        model = _entity_to_model(run)
        self._db.add(model)
        self._db.flush()
        return _model_to_entity(model)

    def update_run(self, run: AgentRun) -> AgentRun:
        """Store the latest state of a run.

        Raises ``LookupError`` when the tenant has no such run.
        """
        model = (
            self._db.query(AgentRunModel)
            .filter(
                AgentRunModel.id == run.id,
                AgentRunModel.tenant_id == run.tenant_id,
            )
            .one_or_none()
        )
        if model is None:
            raise LookupError(f"agent run {run.id} not found for update")
        model.input = run.input
        model.output = run.output
        model.status = run.status.value
        model.steps = [s.to_dict() if hasattr(s, "to_dict") else s for s in run.steps]
        model.total_tokens = run.total_tokens
        model.started_at = run.started_at
        model.completed_at = run.completed_at
        self._db.flush()
        return _model_to_entity(model)

    def get_run(
        self, *, tenant_id: uuid.UUID, run_id: uuid.UUID
    ) -> AgentRun | None:
        model = (
            self._db.query(AgentRunModel)
            .filter(
                AgentRunModel.id == run_id,
                AgentRunModel.tenant_id == tenant_id,
            )
            .one_or_none()
        )
        return _model_to_entity(model) if model else None

    def has_running_run(self, *, agent_id: uuid.UUID) -> bool:
        """True if a run of this agent is still going.

        A run lasts at most a minute; one that is still "running" after ten is
        left over from a restart and must not block deletion forever.
        """
        return self._db.scalar(
            select(AgentRunModel.id)
            .where(
                AgentRunModel.agent_id == agent_id,
                AgentRunModel.status.in_(
                    (AgentRunStatus.STARTED.value, AgentRunStatus.RUNNING.value)
                ),
                AgentRunModel.started_at > datetime.now(UTC) - timedelta(minutes=10),
            )
            .limit(1)
        ) is not None


__all__ = ["ExecutionRepository"]
