"""Use cases of the agents API: create, update, delete and read agents and runs.

A row of another tenant is "not found" (404), never "forbidden", so nobody can
learn that it exists.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from src.agents.domain.entities import Agent, AgentStatus
from src.agents.domain.exceptions import AgentNotFound, AgentRunNotFound
from src.agents.domain.value_objects import AgentConfiguration
from src.agents.infrastructure.repositories import AgentRepository
from src.execution.domain.entities import AgentRun, AgentRunStatus, AgentStep
from src.execution.infrastructure.repositories import ExecutionRepository
from src.shared.exceptions import (
    ConflictException,
    ValidationException,
)


@dataclass(frozen=True, slots=True)
class CreateAgentInput:
    tenant_id: uuid.UUID
    name: str
    system_prompt: str
    model: str
    description: str = ""
    configuration: AgentConfiguration | None = None


class CreateAgentService:
    """Create an agent. ``ConflictException`` when the tenant already uses the name."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = AgentRepository(db)

    def execute(self, input: CreateAgentInput) -> Agent:
        agent = Agent.create(
            tenant_id=input.tenant_id,
            name=input.name,
            description=input.description,
            system_prompt=input.system_prompt,
            model=input.model,
            configuration=input.configuration,
        )
        created = self._repo.create(agent)
        self._db.commit()
        return created


@dataclass(frozen=True, slots=True)
class UpdateAgentInput:
    """The fields to change; ``None`` means "do not change"."""

    tenant_id: uuid.UUID
    agent_id: uuid.UUID
    name: str | None = None
    description: str | None = None
    system_prompt: str | None = None
    model: str | None = None
    configuration: AgentConfiguration | None = None


class UpdateAgentService:
    """Change an agent. An empty update and an archived agent are refused."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = AgentRepository(db)

    def execute(self, input: UpdateAgentInput) -> Agent:
        if not any(
            v is not None
            for v in (
                input.name,
                input.description,
                input.system_prompt,
                input.model,
                input.configuration,
            )
        ):
            raise ValidationException(
                message="update request must change at least one field",
                code=400,
                data={"agent_id": str(input.agent_id)},
            )

        agent = self._repo.get(
            tenant_id=input.tenant_id, agent_id=input.agent_id
        )
        if agent is None:
            raise AgentNotFound(
                message="agent not found",
                code=404,
                data={
                    "agent_id": str(input.agent_id),
                    "tenant_id": str(input.tenant_id),
                },
            )
        if agent.status.is_terminal:
            raise ValidationException(
                message="archived agents cannot be updated",
                code=400,
                data={
                    "agent_id": str(agent.id),
                    "status": agent.status.value,
                },
            )

        updated = agent.with_changes(
            name=input.name,
            description=input.description,
            system_prompt=input.system_prompt,
            model=input.model,
            configuration=input.configuration,
        )
        self._repo.update(updated)
        self._db.commit()
        return updated


@dataclass(frozen=True, slots=True)
class DeleteAgentInput:
    tenant_id: uuid.UUID
    agent_id: uuid.UUID


class DeleteAgentService:
    """Archive an agent, unless one of its runs is still going.

    The row stays (soft delete), so its run history stays too.
    """

    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = AgentRepository(db)

    def execute(self, input: DeleteAgentInput) -> None:
        agent = self._repo.get(
            tenant_id=input.tenant_id, agent_id=input.agent_id
        )
        if agent is None:
            raise AgentNotFound(
                message="agent not found",
                code=404,
                data={
                    "agent_id": str(input.agent_id),
                    "tenant_id": str(input.tenant_id),
                },
            )

        if ExecutionRepository(self._db).has_running_run(agent_id=agent.id):
            raise ConflictException(
                message="cannot delete agent with a running execution",
                code=409,
                data={"agent_id": str(agent.id), "tenant_id": str(agent.tenant_id)},
            )

        deleted = self._repo.delete(
            tenant_id=input.tenant_id, agent_id=input.agent_id
        )
        if not deleted:
            # Another request archived it after the read above.
            raise AgentNotFound(
                message="agent not found",
                code=404,
                data={
                    "agent_id": str(input.agent_id),
                    "tenant_id": str(input.tenant_id),
                },
            )
        self._db.commit()


class GetAgentService:
    """Read one agent of the tenant."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = AgentRepository(db)

    def execute(
        self, *, tenant_id: uuid.UUID, agent_id: uuid.UUID
    ) -> Agent:
        agent = self._repo.get(tenant_id=tenant_id, agent_id=agent_id)
        if agent is None:
            raise AgentNotFound(
                message="agent not found",
                code=404,
                data={
                    "agent_id": str(agent_id),
                    "tenant_id": str(tenant_id),
                },
            )
        return agent


class ListAgentsService:
    """Read one page of the tenant's agents and the total count."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = AgentRepository(db)

    def execute(
        self,
        *,
        tenant_id: uuid.UUID,
        limit: int = 50,
        offset: int = 0,
        status: AgentStatus | None = None,
    ) -> tuple[Sequence[Agent], int]:
        items = self._repo.list(
            tenant_id=tenant_id,
            limit=limit,
            offset=offset,
            status=status,
        )
        total = self._repo.count(tenant_id=tenant_id, status=status)
        return items, total


@dataclass(frozen=True, slots=True)
class FlattenedToolCall:
    """One tool call of a run, as the trace in the UI shows it.

    ``latency_ms`` is the time of the whole step: calls are not timed one by one.
    """

    id: str
    name: str
    result_summary: str
    latency_ms: int | None
    status: str  # "ok" or "error"
    error: str | None


def _ms_between(start: datetime, end: datetime | None) -> int | None:
    """Milliseconds from ``start`` to ``end``, or ``None`` when there is no end."""
    if end is None:
        return None
    if start.tzinfo is None or end.tzinfo is None:
        start = start.replace(tzinfo=UTC) if start.tzinfo is None else start
        end = end.replace(tzinfo=UTC) if end.tzinfo is None else end
    delta = end - start
    return max(int(delta.total_seconds() * 1000), 0)


def _summarise_tool_result(
    raw: Any,
    *,
    max_chars: int = 80,
) -> tuple[str, str, str | None]:
    """Return (one-line summary, status, error text) for a tool result.

    The full result stays in the run's ``steps``.
    """
    if isinstance(raw, dict) and raw.get("error"):
        err = str(raw["error"])
        return ("Tool failed", "error", err[: max_chars + 32])

    if isinstance(raw, str):
        text = raw.strip() or "(no output)"
        return (text[:max_chars], "ok", None)

    if isinstance(raw, dict):
        # Use the tool's own summary if it has one, else count its items.
        for key in ("summary", "message", "text"):
            if key in raw and isinstance(raw[key], str) and raw[key].strip():
                return (raw[key].strip()[:max_chars], "ok", None)
        if "items" in raw and isinstance(raw["items"], list):
            count = len(raw["items"])
            head = raw["items"][0] if raw["items"] else None
            head_repr = (
                f"first={str(head)[: max_chars - 24]}"
                if head is not None
                else "empty"
            )
            return (
                f"{count} item{'s' if count != 1 else ''} ({head_repr})"[
                    :max_chars
                ],
                "ok",
                None,
            )
        if "chunks" in raw and isinstance(raw["chunks"], list):
            count = len(raw["chunks"])
            return (f"{count} chunks", "ok", None)
        if "entities" in raw and isinstance(raw["entities"], list):
            count = len(raw["entities"])
            return (f"{count} entities", "ok", None)
        try:
            text = str(raw)
        except Exception:  # noqa: BLE001
            text = "(unserialisable result)"
        return (text[:max_chars], "ok", None)

    if isinstance(raw, list):
        count = len(raw)
        return (f"{count} item{'s' if count != 1 else ''}", "ok", None)

    if raw is None:
        return ("(no output)", "ok", None)
    try:
        return (str(raw)[:max_chars], "ok", None)
    except Exception:  # noqa: BLE001
        return ("(unserialisable result)", "ok", None)


def flatten_run_tool_calls(run: AgentRun) -> list[FlattenedToolCall]:
    """List a run's tool calls in the order they ran.

    The last step without tool calls is added as ``generate_answer``, so the
    trace also shows the final answer, or why the run ended without one.
    """
    out: list[FlattenedToolCall] = []
    for step in run.steps:
        step_latency = _ms_between(step.started_at, step.completed_at)
        if step.tool_calls:
            for tc in step.tool_calls:
                if not isinstance(tc, dict):
                    continue
                name = str(tc.get("name") or "unknown_tool")
                raw_result = tc.get("result")
                summary, status, err = _summarise_tool_result(raw_result)
                out.append(
                    FlattenedToolCall(
                        id=str(tc.get("id") or f"{name}-{len(out)}"),
                        name=name,
                        result_summary=summary,
                        latency_ms=step_latency,
                        status=status,
                        error=err,
                    )
                )
    final_step = _pick_final_answer_step(run.steps)
    if final_step is not None:
        out.append(
            FlattenedToolCall(
                id=f"final-{final_step.iteration}",
                name="generate_answer",
                result_summary=(final_step.output or "(no output)").strip()[:80],
                latency_ms=_ms_between(
                    final_step.started_at, final_step.completed_at
                ),
                status=("error" if final_step.error else "ok"),
                error=final_step.error,
            )
        )
    return out


def _pick_final_answer_step(
    steps: tuple[AgentStep, ...],
) -> AgentStep | None:
    """Return the last step without tool calls, if it has an output or an error."""
    final: AgentStep | None = None
    for step in steps:
        if not step.tool_calls:
            final = step
    if final is None:
        return None
    if final.output.strip() or final.error:
        return final
    return None


class GetAgentRunService:
    """Read one run of the tenant."""

    def __init__(self, db: Session) -> None:
        self._db = db
        self._run_repo = ExecutionRepository(db)

    def execute(
        self, *, tenant_id: uuid.UUID, run_id: uuid.UUID
    ) -> AgentRun:
        run = self._run_repo.get_run(
            tenant_id=tenant_id, run_id=run_id
        )
        if run is None:
            raise AgentRunNotFound(
                message="agent run not found",
                code=404,
                data={
                    "run_id": str(run_id),
                    "tenant_id": str(tenant_id),
                },
            )
        return run


def serialise_run_step(step: AgentStep) -> dict[str, Any]:
    """One step as API data. The web client depends on this shape."""
    return {
        "iteration": step.iteration,
        "output": step.output,
        "tool_calls": [tc for tc in step.tool_calls if isinstance(tc, dict)],
        "error": step.error,
        "started_at": step.started_at.isoformat() if step.started_at else None,
        "completed_at": (
            step.completed_at.isoformat() if step.completed_at else None
        ),
        "latency_ms": _ms_between(step.started_at, step.completed_at),
    }


def serialise_run(run: AgentRun) -> dict[str, Any]:
    """A run as API data: every step, and the flat list of tool calls.

    The web client depends on this shape.
    """
    return {
        "id": str(run.id),
        "agent_id": str(run.agent_id),
        "tenant_id": str(run.tenant_id),
        "user_id": str(run.user_id),
        "input": run.input,
        "output": run.output,
        "status": run.status.value
        if isinstance(run.status, AgentRunStatus)
        else str(run.status),
        "iterations": len(run.steps),
        "tool_call_count": sum(len(s.tool_calls) for s in run.steps),
        "total_tokens": run.total_tokens,
        "started_at": run.started_at.isoformat() if run.started_at else None,
        "completed_at": (
            run.completed_at.isoformat() if run.completed_at else None
        ),
        "steps": [serialise_run_step(s) for s in run.steps],
        "tool_calls": [
            {
                "id": tc.id,
                "name": tc.name,
                "result_summary": tc.result_summary,
                "latency_ms": tc.latency_ms,
                "status": tc.status,
                "error": tc.error,
            }
            for tc in flatten_run_tool_calls(run)
        ],
    }


__all__ = [
    "CreateAgentInput",
    "CreateAgentService",
    "DeleteAgentInput",
    "DeleteAgentService",
    "FlattenedToolCall",
    "GetAgentRunService",
    "GetAgentService",
    "ListAgentsService",
    "UpdateAgentInput",
    "UpdateAgentService",
    "flatten_run_tool_calls",
    "serialise_run",
    "serialise_run_step",
]
