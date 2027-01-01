"""The agent loop: ask the model, run the tools it asks for, repeat until it
answers or a limit stops it.

It only talks to the model and the tools; ``executor`` saves the run.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from src.agents.application.limits import ExecutionGuard, LoopDetector
from src.agents.domain.entities import Agent
from src.agents.domain.exceptions import AgentExecutionFailed
from src.core.llm import LLMProvider, ToolCallRequest
from src.execution.domain.entities import AgentRun, AgentStep
from src.shared.exceptions import BaseAppException
from src.tools.domain.interfaces import BaseTool

logger = logging.getLogger(__name__)


@dataclass
class AgentLoopResult:
    """The loop's final state. ``finished`` is False when it was stopped."""

    run: AgentRun
    finished: bool
    stop_reason: str | None = None


async def run_agent_loop(
    *,
    agent: Agent,
    run: AgentRun,
    prompt: str,
    llm: LLMProvider,
    tools: Mapping[str, BaseTool],
    guard: ExecutionGuard,
    loop_detector: LoopDetector,
    on_progress: Callable[[AgentRun], None] = lambda run: None,
) -> AgentLoopResult:
    """Run ``agent`` on ``prompt`` with ``tools`` (already filtered to the
    agent's allow-list).

    ``on_progress`` gets the run after every model call and step, so a caller
    that cancels the loop or sees it raise still has the work done so far.
    """
    messages: list[dict[str, Any]] = [{"role": "user", "content": prompt}]
    descriptions = [tool.describe() for tool in tools.values()]
    run = run.mark_running()
    iteration = 0
    tool_call_count = 0

    while True:
        iteration += 1
        guard.check_iteration(iteration)
        guard.check_elapsed()
        started_at = datetime.now(UTC)

        reply = await llm.generate(
            model=agent.model,
            system=agent.system_prompt,
            messages=messages,
            tools=descriptions or None,
            temperature=agent.configuration.temperature,
            max_tokens=agent.configuration.max_tokens,
        )
        run = run.add_tokens(reply.prompt_tokens + reply.completion_tokens)
        on_progress(run)

        if not reply.tool_calls:
            if not reply.output.strip():
                raise AgentExecutionFailed(
                    message=f"the model returned no answer ({reply.finish_reason})",
                    code=502,
                    data={"finish_reason": reply.finish_reason},
                )
            run = run.record_step(
                AgentStep(
                    iteration=iteration,
                    output=reply.output,
                    started_at=started_at,
                    completed_at=datetime.now(UTC),
                )
            )
            return AgentLoopResult(
                run=run.complete(output=reply.output),
                finished=True,
                stop_reason=reply.finish_reason,
            )

        messages.append(
            {
                "role": "assistant",
                "content": reply.output or "",
                "tool_calls": [
                    {
                        "id": call.id,
                        "type": "function",
                        "function": {"name": call.name, "arguments": json.dumps(call.arguments)},
                    }
                    for call in reply.tool_calls
                ],
            }
        )

        records: list[dict[str, Any]] = []
        for call in reply.tool_calls:
            tool_call_count += 1
            guard.check_tool_calls(tool_call_count)
            result = await _call_tool(tools, call)
            # Arguments count: six different searches are work, not a loop.
            loop_detector.observe(f"{call.name}:{json.dumps(call.arguments, sort_keys=True)}")
            records.append(
                {"id": call.id, "name": call.name, "arguments": call.arguments, "result": result}
            )
            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": call.id,
                    "content": result if isinstance(result, str) else json.dumps(result, default=str),
                }
            )

        run = run.record_step(
            AgentStep(
                iteration=iteration,
                output=reply.output,
                tool_calls=tuple(records),
                started_at=started_at,
                completed_at=datetime.now(UTC),
            )
        )
        on_progress(run)

        if loop_detector.is_looping():
            return AgentLoopResult(
                run=run.stop(reason="loop detected"), finished=False, stop_reason="loop_detected"
            )


async def _call_tool(tools: Mapping[str, BaseTool], call: ToolCallRequest) -> Any:
    """Errors go back to the model as a result, so it can correct itself."""
    tool = tools.get(call.name)
    if tool is None:
        return {"error": f"tool '{call.name}' is not available to this agent"}
    try:
        return await tool.execute(**call.arguments)
    except (TypeError, ValueError, BaseAppException) as exc:  # wrong arguments
        return {"error": f"{type(exc).__name__}: {exc}"}
    except Exception as exc:  # noqa: BLE001 - recoverable by design
        # Members read the run, and a driver's text can name hosts: only log it.
        logger.exception("Agent tool %s failed", call.name)
        return {"error": type(exc).__name__}


__all__ = ["AgentLoopResult", "run_agent_loop"]
