"""Runs an agent: loads it, gives it tools and graph facts, runs the loop inside
a time budget, and saves the outcome also when the run fails.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from dataclasses import dataclass
from typing import TYPE_CHECKING

from sqlalchemy.orm import Session

from src.agents.application.agent_loop import run_agent_loop
from src.agents.application.limits import (
    ExecutionGuard,
    ExecutionGuardTripped,
    ExecutionLimits,
    LoopDetector,
)
from src.agents.domain.entities import Agent
from src.agents.domain.exceptions import AgentNotFound
from src.agents.infrastructure.repositories import AgentRepository
from src.core.llm import LLMProvider, MeteredLLMProvider
from src.execution.domain.entities import AgentRun
from src.execution.infrastructure.repositories import ExecutionRepository
from src.observability.infrastructure.metrics import AGENT_RUNS_TOTAL
from src.observability.infrastructure.otel import get_tracer
from src.tools.application.document_search import DocumentSearchTool, SearchDocuments
from src.tools.domain.interfaces import BaseTool

if TYPE_CHECKING:
    from src.graph_retrieval.application.services import GraphRetrievalService
    from src.observability.application.billable import BillableRecorder

logger = logging.getLogger(__name__)

# Wall-clock limit for one run.
_RUN_TIME_BUDGET_SECONDS = 60.0
_MAX_TOOL_CALLS = 20


@dataclass(frozen=True, slots=True)
class AgentRunResult:
    run: AgentRun
    finished: bool
    stop_reason: str | None = None


class AgentExecutor:
    def __init__(
        self,
        db: Session,
        *,
        llm: LLMProvider,
        search: SearchDocuments,
        billable: BillableRecorder,
        graph_retrieval: GraphRetrievalService | None = None,
    ) -> None:
        self._db = db
        self._llm = llm
        self._search = search
        self._billable = billable
        self._graph_retrieval = graph_retrieval
        self._agent_repo = AgentRepository(db)
        self._run_repo = ExecutionRepository(db)

    async def execute_async(
        self,
        *,
        tenant_id: uuid.UUID,
        agent_id: uuid.UUID,
        user_id: uuid.UUID,
        message: str,
    ) -> AgentRunResult:
        agent = self._agent_repo.get(tenant_id=tenant_id, agent_id=agent_id)
        if agent is None:
            raise AgentNotFound(
                message="agent not found",
                code=404,
                data={"agent_id": str(agent_id), "tenant_id": str(tenant_id)},
            )
        agent.ensure_runnable()

        run = self._run_repo.create_run(
            AgentRun.start(agent_id=agent.id, tenant_id=tenant_id, user_id=user_id, input=message)
        )
        self._db.commit()

        with get_tracer("cortex.agents").start_as_current_span(
            f"invoke_agent {agent.model}",
            attributes={
                "gen_ai.operation.name": "invoke_agent",
                "gen_ai.agent.id": str(agent.id),
                "gen_ai.agent.name": agent.name,
                "gen_ai.request.model": agent.model,
                "tenant_id": str(tenant_id),
                "agent_run_id": str(run.id),
            },
        ) as span:
            result = await self._run(agent, run)
            span.set_attribute("agent_run.outcome", result.run.status.value)
            span.set_attribute("agent_run.steps", len(result.run.steps))
            span.set_attribute("agent_run.total_tokens", result.run.total_tokens)

        self._run_repo.update_run(result.run)
        self._db.commit()
        AGENT_RUNS_TOTAL.labels(outcome=result.run.status.value).inc()
        return result

    async def _run(self, agent: Agent, run: AgentRun) -> AgentRunResult:
        """Run the loop. A failure also returns a finished run, with the steps
        and tokens so far."""
        progress = run

        def keep(latest: AgentRun) -> None:
            nonlocal progress
            progress = latest

        try:
            # The guard checks time between steps; wait_for also stops one
            # model or tool call that runs past the budget.
            result = await asyncio.wait_for(
                run_agent_loop(
                    agent=agent,
                    run=run,
                    prompt=await self._with_graph_facts(agent.tenant_id, run.input),
                    llm=MeteredLLMProvider(
                        self._llm,
                        billable=self._billable,
                        tenant_id=agent.tenant_id,
                        operation="agent",
                    ),
                    tools=self._tools_for(agent),
                    guard=ExecutionGuard(
                        ExecutionLimits(
                            max_iterations=agent.configuration.max_iterations,
                            max_execution_time_seconds=_RUN_TIME_BUDGET_SECONDS,
                            max_tool_calls=_MAX_TOOL_CALLS,
                        )
                    ),
                    loop_detector=LoopDetector(),
                    on_progress=keep,
                ),
                timeout=_RUN_TIME_BUDGET_SECONDS,
            )
            return AgentRunResult(result.run, result.finished, result.stop_reason)
        except TimeoutError:
            reason = f"max_execution_time_seconds={_RUN_TIME_BUDGET_SECONDS} exceeded"
            return AgentRunResult(progress.stop(reason=reason), False, reason)
        except ExecutionGuardTripped as exc:
            return AgentRunResult(progress.stop(reason=exc.message), False, exc.message)
        except Exception as exc:  # noqa: BLE001 - becomes a failed run
            # The text can name hosts or keys, and members read the run: keep
            # the type there and the rest in the log.
            logger.exception("Agent run %s failed", run.id)
            return AgentRunResult(progress.fail(error=type(exc).__name__), False, "exception")

    def _tools_for(self, agent: Agent) -> dict[str, BaseTool]:
        tools: list[BaseTool] = [DocumentSearchTool(agent.tenant_id, self._search)]
        allowed = agent.configuration.allowed_tools
        return {tool.name: tool for tool in tools if allowed is None or tool.name in allowed}

    async def _with_graph_facts(self, tenant_id: uuid.UUID, message: str) -> str:
        """Put matching graph facts before the message. Without them the run goes on."""
        if self._graph_retrieval is None:
            return message
        try:
            facts = await asyncio.to_thread(
                self._graph_retrieval.facts, tenant_id=tenant_id, query=message
            )
        except Exception as exc:  # noqa: BLE001 - the agent works without them
            logger.warning("Graph facts unavailable for an agent run: %s", exc)
            self._db.rollback()
            return message
        if not facts:
            return message
        lines = "\n".join(f"- {fact}" for fact in facts)
        return f"## Relevant Knowledge Graph Context\n\n{lines}\n\n---\n\n{message}"


__all__ = ["AgentExecutor", "AgentRunResult"]
