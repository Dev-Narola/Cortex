"""The agent loop, with a scripted model and stub tools."""

from __future__ import annotations

import uuid
from typing import Any

import pytest

from src.agents.application.agent_loop import run_agent_loop
from src.agents.application.limits import (
    ExecutionGuard,
    ExecutionGuardTripped,
    ExecutionLimits,
    LoopDetector,
)
from src.agents.domain.entities import Agent
from src.agents.domain.exceptions import AgentExecutionFailed
from src.core.llm import LLMProvider, LLMResult, ToolCallRequest
from src.execution.domain.entities import AgentRun, AgentRunStatus
from src.tools.domain.interfaces import BaseTool


class _StubTool(BaseTool):
    def __init__(self, name: str = "search", error: Exception | None = None) -> None:
        self.name = name
        self.error = error

    def describe(self) -> dict[str, Any]:
        return {"name": self.name, "description": "stub", "parameters": {"type": "object"}}

    async def execute(self, **kwargs: Any) -> Any:
        if self.error:
            raise self.error
        return "ok"


class _ScriptedLLM(LLMProvider):
    def __init__(self, *results: LLMResult) -> None:
        self.results = list(results)
        self.seen: list[list[dict]] = []

    async def generate(self, *, messages, **_kwargs) -> LLMResult:
        self.seen.append(list(messages))
        return self.results.pop(0)


def _calls(name: str = "search", **arguments: Any) -> LLMResult:
    call = ToolCallRequest(id=str(uuid.uuid4()), name=name, arguments=arguments)
    return LLMResult(output="", tool_calls=(call,), finish_reason="tool_calls", prompt_tokens=10)


ANSWER = LLMResult(output="42", prompt_tokens=5, completion_tokens=2)


async def _run(llm: LLMProvider, *tools: BaseTool, max_iterations: int = 20, **kwargs):
    agent = Agent.create(tenant_id=uuid.uuid4(), name="A", system_prompt="s", model="m")
    run = AgentRun.start(
        agent_id=agent.id, tenant_id=agent.tenant_id, user_id=uuid.uuid4(), input="hi"
    )
    return await run_agent_loop(
        agent=agent,
        run=run,
        prompt="hi",
        llm=llm,
        tools={tool.name: tool for tool in tools},
        guard=ExecutionGuard(ExecutionLimits(max_iterations=max_iterations)),
        loop_detector=LoopDetector(),
        **kwargs,
    )


@pytest.mark.asyncio
async def test_calls_the_tool_then_answers():
    llm = _ScriptedLLM(_calls(query="x"), ANSWER)
    result = await _run(llm, _StubTool())
    assert result.finished and result.run.status is AgentRunStatus.COMPLETED
    assert result.run.output == "42"
    assert result.run.total_tokens == 17
    assert [len(step.tool_calls) for step in result.run.steps] == [1, 0]
    assert llm.seen[1][-1]["content"] == "ok"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("tools", "message"),
    [
        ((), "not available"),
        ((_StubTool(error=ValueError("bad")),), "ValueError: bad"),
        ((_StubTool(error=RuntimeError("host db-1")),), '{"error": "RuntimeError"}'),
    ],
)
async def test_a_failed_tool_call_goes_back_to_the_model(tools, message):
    """Also a tool outside the agent's allow-list: it is simply not in ``tools``."""
    llm = _ScriptedLLM(_calls(), ANSWER)
    result = await _run(llm, *tools)
    assert result.finished
    assert message in llm.seen[1][-1]["content"]


@pytest.mark.asyncio
async def test_repeating_the_same_call_is_a_loop_but_new_arguments_are_not():
    same = await _run(_ScriptedLLM(*[_calls(query="x")] * 8), _StubTool())
    assert (same.finished, same.stop_reason) == (False, "loop_detected")
    assert same.run.status is AgentRunStatus.STOPPED

    different = [_calls(query=str(i)) for i in range(8)]
    assert (await _run(_ScriptedLLM(*different, ANSWER), _StubTool())).finished


@pytest.mark.asyncio
async def test_iteration_cap_keeps_the_work_done():
    seen: list[AgentRun] = []
    with pytest.raises(ExecutionGuardTripped):
        await _run(
            _ScriptedLLM(_calls(query="1"), _calls(query="2")),
            _StubTool(),
            max_iterations=2,
            on_progress=seen.append,
        )
    assert len(seen[-1].steps) == 2 and seen[-1].total_tokens == 20


@pytest.mark.asyncio
async def test_an_empty_answer_is_a_failure():
    with pytest.raises(AgentExecutionFailed):
        await _run(_ScriptedLLM(LLMResult(output="", finish_reason="length")))
