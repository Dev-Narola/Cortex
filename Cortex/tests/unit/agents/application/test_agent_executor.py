"""The executor: every ending is saved, with the work and usage so far."""

from __future__ import annotations

import asyncio
import time
from unittest.mock import MagicMock

import pytest

from src.agents.application import executor as executor_mod
from src.agents.application.executor import AgentExecutor
from src.agents.domain.entities import Agent
from src.agents.domain.value_objects import AgentConfiguration
from src.agents.infrastructure.repositories import AgentRepository
from src.core.llm import LLMResult, ToolCallRequest
from src.execution.infrastructure.repositories import ExecutionRepository

SEARCH = LLMResult(
    output="",
    tool_calls=(ToolCallRequest(id="1", name="search_documents", arguments={"query": "x"}),),
    finish_reason="tool_calls",
    prompt_tokens=7,
)


class _LLM:
    """Plays a script; an exception is raised, ``None`` hangs."""

    default_model = "m"

    def __init__(self, *script):
        self.script = list(script)
        self.tools = None

    async def generate(self, *, tools=None, **_kwargs):
        self.tools = tools
        step = self.script.pop(0)
        if step is None:
            await asyncio.sleep(30)
        if isinstance(step, Exception):
            raise step
        return step


@pytest.fixture
def run_agent(db_session, tenant_id, user_id):
    def run(llm, allowed_tools=None):
        agent = AgentRepository(db_session).create(
            Agent.create(
                tenant_id=tenant_id,
                name="a",
                system_prompt="s",
                model="m",
                configuration=AgentConfiguration(allowed_tools=allowed_tools),
            )
        )
        db_session.commit()
        searches = []

        async def search(tenant, query, *, limit):
            searches.append((tenant, query))
            return [{"document_title": "Doc", "content": "fact"}]

        billable = MagicMock()
        executor = AgentExecutor(db_session, llm=llm, search=search, billable=billable)
        result = asyncio.run(
            executor.execute_async(
                tenant_id=tenant_id, agent_id=agent.id, user_id=user_id, message="hi"
            )
        )
        saved = ExecutionRepository(db_session).get_run(tenant_id=tenant_id, run_id=result.run.id)
        return result, saved, searches, billable

    return run


def test_searches_the_tenants_documents_then_answers(run_agent, tenant_id):
    result, saved, searches, billable = run_agent(_LLM(SEARCH, LLMResult(output="done")))
    assert result.finished
    assert (saved.status.value, saved.output) == ("completed", "done")
    assert searches == [(tenant_id, "x")]
    assert [c.kwargs["operation"] for c in billable.record_completion.call_args_list] == ["agent"] * 2


def test_hanging_model_is_stopped_at_the_budget_and_keeps_its_steps(run_agent, monkeypatch):
    monkeypatch.setattr(executor_mod, "_RUN_TIME_BUDGET_SECONDS", 0.3)
    started = time.monotonic()
    result, saved, *_ = run_agent(_LLM(SEARCH, None))
    assert time.monotonic() - started < 5
    assert "max_execution_time_seconds" in result.stop_reason
    assert (saved.status.value, saved.total_tokens) == ("stopped", 7)
    assert saved.steps[0].tool_calls


def test_provider_error_is_saved_without_its_text(run_agent):
    result, saved, *_ = run_agent(_LLM(RuntimeError("key sk-123 rejected")))
    assert result.stop_reason == "exception"
    assert saved.status.value == "failed"
    assert saved.steps[-1].error == "RuntimeError"


def test_empty_allow_list_means_no_tools(run_agent):
    llm = _LLM(LLMResult(output="done"))
    run_agent(llm, allowed_tools=frozenset())
    assert llm.tools is None
