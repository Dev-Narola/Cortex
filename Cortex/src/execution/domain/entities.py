"""A run: one execution of an agent, with its steps, its output and its status."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from enum import Enum
from typing import Any, Self


class AgentRunStatus(str, Enum):
    """Life of a run; the last three are final."""

    STARTED = "started"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    STOPPED = "stopped"

    @property
    def is_terminal(self) -> bool:
        """True when the run has ended."""
        return self in (
            AgentRunStatus.COMPLETED,
            AgentRunStatus.FAILED,
            AgentRunStatus.STOPPED,
        )


@dataclass(frozen=True, slots=True)
class AgentStep:
    """One round of the loop: a model answer and the tool calls that followed.

    Each entry of ``tool_calls`` holds the call's id, name, arguments and result.
    ``error`` is set on the last step of a run that failed or was stopped.
    """

    iteration: int
    output: str = ""
    tool_calls: tuple[dict[str, Any], ...] = ()
    error: str | None = None
    started_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    completed_at: datetime | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "iteration": self.iteration,
            "output": self.output,
            "tool_calls": list(self.tool_calls),
            "error": self.error,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": (
                self.completed_at.isoformat() if self.completed_at else None
            ),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Self:
        return cls(
            iteration=int(data["iteration"]),
            output=str(data.get("output", "")),
            tool_calls=tuple(data.get("tool_calls", ())),
            error=data.get("error"),
            started_at=(
                datetime.fromisoformat(data["started_at"])
                if data.get("started_at")
                else datetime.now(UTC)
            ),
            completed_at=(
                datetime.fromisoformat(data["completed_at"])
                if data.get("completed_at")
                else None
            ),
        )


@dataclass(frozen=True, slots=True)
class AgentRun:
    """One execution of an agent. Instances never change; each update is a copy."""

    id: uuid.UUID
    agent_id: uuid.UUID
    tenant_id: uuid.UUID
    # Who started the run.
    user_id: uuid.UUID
    # The user's message, as it was sent.
    input: str
    # Empty unless the run completed.
    output: str = ""
    status: AgentRunStatus = AgentRunStatus.STARTED
    steps: tuple[AgentStep, ...] = ()
    started_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    completed_at: datetime | None = None
    # Over all model calls of the run.
    total_tokens: int = 0

    @classmethod
    def start(
        cls,
        *,
        agent_id: uuid.UUID,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        input: str,
        now: datetime | None = None,
    ) -> Self:
        if not input.strip():
            raise ValueError("input is required")
        return cls(
            id=uuid.uuid4(),
            agent_id=agent_id,
            tenant_id=tenant_id,
            user_id=user_id,
            input=input,
            status=AgentRunStatus.STARTED,
            steps=(),
            started_at=now or datetime.now(UTC),
            completed_at=None,
            total_tokens=0,
        )

    @classmethod
    def from_persistence(
        cls,
        *,
        id: uuid.UUID,
        agent_id: uuid.UUID,
        tenant_id: uuid.UUID,
        user_id: uuid.UUID,
        input: str,
        output: str,
        status: str | AgentRunStatus,
        steps: list[dict[str, Any]],
        started_at: datetime,
        completed_at: datetime | None,
        total_tokens: int,
    ) -> Self:
        if isinstance(status, str):
            status = AgentRunStatus(status)
        return cls(
            id=id,
            agent_id=agent_id,
            tenant_id=tenant_id,
            user_id=user_id,
            input=input,
            output=output,
            status=status,
            steps=tuple(AgentStep.from_dict(s) for s in steps),
            started_at=started_at,
            completed_at=completed_at,
            total_tokens=total_tokens,
        )

    def mark_running(self) -> Self:
        if self.status is not AgentRunStatus.STARTED:
            return self
        return replace(self, status=AgentRunStatus.RUNNING)

    def record_step(self, step: AgentStep) -> Self:
        return replace(self, steps=self.steps + (step,))

    def complete(
        self, *, output: str, now: datetime | None = None, total_tokens: int | None = None
    ) -> Self:
        return replace(
            self,
            status=AgentRunStatus.COMPLETED,
            output=output,
            completed_at=now or datetime.now(UTC),
            total_tokens=self.total_tokens if total_tokens is None else total_tokens,
        )

    def fail(self, *, error: str, now: datetime | None = None) -> Self:
        # A last step carries the reason, so readers of the run can see it.
        failed_step = AgentStep(
            iteration=len(self.steps) + 1,
            output="",
            tool_calls=(),
            error=error,
            started_at=now or datetime.now(UTC),
            completed_at=now or datetime.now(UTC),
        )
        return replace(
            self,
            status=AgentRunStatus.FAILED,
            completed_at=now or datetime.now(UTC),
            steps=self.steps + (failed_step,),
        )

    def stop(self, *, reason: str | None = None, now: datetime | None = None) -> Self:
        if self.status.is_terminal:
            return self
        return replace(
            self,
            status=AgentRunStatus.STOPPED,
            completed_at=now or datetime.now(UTC),
            steps=(
                *self.steps,
                AgentStep(
                    iteration=len(self.steps) + 1,
                    output="",
                    tool_calls=(),
                    error=reason or "stopped by guard",
                    started_at=now or datetime.now(UTC),
                    completed_at=now or datetime.now(UTC),
                ),
            ),
        )

    def add_tokens(self, tokens: int) -> Self:
        return replace(self, total_tokens=self.total_tokens + int(tokens))


__all__ = [
    "AgentRun",
    "AgentRunStatus",
    "AgentStep",
]
