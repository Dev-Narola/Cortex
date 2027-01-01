"""REST API of agents and their runs."""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from src.agents.application.executor import AgentExecutor
from src.agents.application.services import (
    CreateAgentInput,
    CreateAgentService,
    DeleteAgentInput,
    DeleteAgentService,
    GetAgentRunService,
    GetAgentService,
    ListAgentsService,
    UpdateAgentInput,
    UpdateAgentService,
    flatten_run_tool_calls,
    serialise_run,
)
from src.agents.domain.entities import Agent, AgentStatus
from src.agents.domain.value_objects import AgentConfiguration
from src.core.dependencies import get_agent_executor, get_current_user, get_db, require_member
from src.limits.infrastructure.request_limits import enforce_agent_run


class AgentConfigurationPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_iterations: int = Field(10, ge=1, le=100)
    temperature: float = Field(0.2, ge=0.0, le=2.0)
    max_tokens: int = Field(1024, ge=1, le=32_000)
    allowed_tools: list[str] | None = None


class CreateAgentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=255)
    description: str = Field("", max_length=2000)
    system_prompt: str = Field(..., min_length=1)
    model: str = Field(..., min_length=1, max_length=255)
    configuration: AgentConfigurationPayload | None = None


class UpdateAgentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(None, min_length=1, max_length=255)
    description: str | None = Field(None, max_length=2000)
    system_prompt: str | None = Field(None, min_length=1)
    model: str | None = Field(None, min_length=1, max_length=255)
    configuration: AgentConfigurationPayload | None = None


class AgentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    tenant_id: uuid.UUID
    name: str
    description: str
    system_prompt: str
    model: str
    status: AgentStatus
    configuration: AgentConfigurationPayload
    created_at: Any
    updated_at: Any


class AgentListResponse(BaseModel):
    items: list[AgentResponse]
    total: int
    limit: int
    offset: int


class ExecuteAgentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    message: str = Field(..., min_length=1, max_length=16_384)


class ExecuteAgentResponse(BaseModel):
    run_id: uuid.UUID
    status: str
    result: str = ""
    iterations: int = 0
    tool_calls: int = 0
    stop_reason: str | None = None


class AgentToolCallSchema(BaseModel):
    """One tool call of a run, as the trace shows it."""

    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    result_summary: str
    latency_ms: int | None = None
    # "ok" or "error". A string, so that a new value does not break clients.
    status: str = "ok"
    error: str | None = None


class AgentStepSchema(BaseModel):
    """One step of a run: a model answer and the tool calls that followed."""

    model_config = ConfigDict(extra="forbid")

    iteration: int
    output: str = ""
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)
    error: str | None = None
    started_at: str | None = None
    completed_at: str | None = None
    latency_ms: int | None = None


class AgentRunSchema(BaseModel):
    """A run with all its steps.

    `tool_calls` is the flat list of the calls in `steps`, plus the final answer
    as `generate_answer`.
    """

    model_config = ConfigDict(extra="forbid")

    id: uuid.UUID
    agent_id: uuid.UUID
    tenant_id: uuid.UUID
    user_id: uuid.UUID
    input: str
    output: str = ""
    status: str
    iterations: int = 0
    tool_call_count: int = 0
    total_tokens: int = 0
    started_at: str | None = None
    completed_at: str | None = None
    steps: list[AgentStepSchema] = Field(default_factory=list)
    tool_calls: list[AgentToolCallSchema] = Field(default_factory=list)


class AgentToolCallsResponse(BaseModel):
    """The tool calls of one run."""

    model_config = ConfigDict(extra="forbid")

    run_id: uuid.UUID
    agent_id: uuid.UUID
    status: str
    tool_calls: list[AgentToolCallSchema] = Field(default_factory=list)


def _agent_to_response(agent: Agent) -> AgentResponse:
    return AgentResponse(
        id=agent.id,
        tenant_id=agent.tenant_id,
        name=agent.name,
        description=agent.description,
        system_prompt=agent.system_prompt,
        model=agent.model,
        status=agent.status,
        configuration=AgentConfigurationPayload(
            max_iterations=agent.configuration.max_iterations,
            temperature=agent.configuration.temperature,
            max_tokens=agent.configuration.max_tokens,
            allowed_tools=(
                sorted(agent.configuration.allowed_tools)
                if agent.configuration.allowed_tools is not None
                else None
            ),
        ),
        created_at=agent.created_at,
        updated_at=agent.updated_at,
    )


def _payload_to_value_object(
    payload: AgentConfigurationPayload | None,
) -> AgentConfiguration:
    if payload is None:
        return AgentConfiguration()
    return AgentConfiguration(
        max_iterations=payload.max_iterations,
        temperature=payload.temperature,
        max_tokens=payload.max_tokens,
        allowed_tools=(
            frozenset(payload.allowed_tools) if payload.allowed_tools is not None else None
        ),
    )


router = APIRouter(prefix="/agents", tags=["agents"])


@router.post(
    "",
    response_model=AgentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an agent",
)
def create_agent(
    request: CreateAgentRequest,
    db: Annotated[Session, Depends(get_db)],
    current: Annotated[tuple, Depends(require_member)],
) -> AgentResponse:
    user, tenant = current
    service = CreateAgentService(db)
    agent = service.execute(
        CreateAgentInput(
            tenant_id=tenant.id,
            name=request.name,
            system_prompt=request.system_prompt,
            model=request.model,
            description=request.description,
            configuration=_payload_to_value_object(request.configuration),
        )
    )
    return _agent_to_response(agent)


@router.get(
    "",
    response_model=AgentListResponse,
    summary="List the tenant's agents",
)
def list_agents(
    db: Annotated[Session, Depends(get_db)],
    current: Annotated[tuple, Depends(get_current_user)],
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    status_filter: AgentStatus | None = Query(None, alias="status"),
) -> AgentListResponse:
    user, tenant = current
    service = ListAgentsService(db)
    items, total = service.execute(
        tenant_id=tenant.id, limit=limit, offset=offset, status=status_filter
    )
    return AgentListResponse(
        items=[_agent_to_response(a) for a in items],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{agent_id}",
    response_model=AgentResponse,
    summary="Get a single agent",
)
def get_agent(
    agent_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current: Annotated[tuple, Depends(get_current_user)],
) -> AgentResponse:
    user, tenant = current
    service = GetAgentService(db)
    agent = service.execute(tenant_id=tenant.id, agent_id=agent_id)
    return _agent_to_response(agent)


@router.patch(
    "/{agent_id}",
    response_model=AgentResponse,
    summary="Partially update an agent",
)
def update_agent(
    agent_id: uuid.UUID,
    request: UpdateAgentRequest,
    db: Annotated[Session, Depends(get_db)],
    current: Annotated[tuple, Depends(require_member)],
) -> AgentResponse:
    user, tenant = current
    service = UpdateAgentService(db)
    agent = service.execute(
        UpdateAgentInput(
            tenant_id=tenant.id,
            agent_id=agent_id,
            name=request.name,
            description=request.description,
            system_prompt=request.system_prompt,
            model=request.model,
            # None means "leave the settings alone", not "back to defaults".
            configuration=(
                _payload_to_value_object(request.configuration) if request.configuration else None
            ),
        )
    )
    return _agent_to_response(agent)


@router.delete(
    "/{agent_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft-delete an agent",
)
def delete_agent(
    agent_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current: Annotated[tuple, Depends(require_member)],
) -> None:
    user, tenant = current
    service = DeleteAgentService(db)
    service.execute(DeleteAgentInput(tenant_id=tenant.id, agent_id=agent_id))
    return None


@router.post(
    "/{agent_id}/execute",
    response_model=ExecuteAgentResponse,
    summary="Run the agent once",
)
async def execute_agent(
    agent_id: uuid.UUID,
    request: ExecuteAgentRequest,
    db: Annotated[Session, Depends(get_db)],
    current: Annotated[tuple, Depends(require_member)],
    executor: Annotated[AgentExecutor, Depends(get_agent_executor)],
) -> ExecuteAgentResponse:
    user, tenant = current
    enforce_agent_run(db, tenant.id)
    result = await executor.execute_async(
        tenant_id=tenant.id,
        agent_id=agent_id,
        user_id=user.id,
        message=request.message,
    )
    return ExecuteAgentResponse(
        run_id=result.run.id,
        status=result.run.status.value,
        result=result.run.output,
        iterations=len(result.run.steps),
        tool_calls=sum(len(s.tool_calls) for s in result.run.steps),
        stop_reason=result.stop_reason,
    )


@router.get(
    "/runs/{run_id}",
    response_model=AgentRunSchema,
    summary="Fetch a single agent run (with steps and flattened tool calls)",
    responses={
        200: {"description": "Run fetched successfully"},
        404: {"description": "Run not found in this tenant"},
    },
)
def get_agent_run(
    run_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current: Annotated[tuple, Depends(get_current_user)],
) -> AgentRunSchema:
    """Return a run with every step the agent took.

    `tool_calls` lists the calls of all steps in order. The final answer is the
    last entry, named `generate_answer`.
    """
    user, tenant = current
    service = GetAgentRunService(db)
    run = service.execute(tenant_id=tenant.id, run_id=run_id)
    payload = serialise_run(run)
    return AgentRunSchema.model_validate(payload)


@router.get(
    "/runs/{run_id}/tool-calls",
    response_model=AgentToolCallsResponse,
    summary="Fetch the tool-call trace for a run",
    responses={
        200: {"description": "Tool calls fetched successfully"},
        404: {"description": "Run not found in this tenant"},
    },
)
def get_agent_run_tool_calls(
    run_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current: Annotated[tuple, Depends(get_current_user)],
) -> AgentToolCallsResponse:
    """Return a run's tool calls in order, with a short result and the time of each.

    The final answer is the last entry, named `generate_answer`. For the full
    results use `GET /agents/runs/{run_id}`.
    """
    user, tenant = current
    service = GetAgentRunService(db)
    run = service.execute(tenant_id=tenant.id, run_id=run_id)
    flat = flatten_run_tool_calls(run)
    return AgentToolCallsResponse(
        run_id=run.id,
        agent_id=run.agent_id,
        status=run.status.value,
        tool_calls=[
            AgentToolCallSchema(
                id=tc.id,
                name=tc.name,
                result_summary=tc.result_summary,
                latency_ms=tc.latency_ms,
                status=tc.status,
                error=tc.error,
            )
            for tc in flat
        ],
    )


__all__ = ["router"]
