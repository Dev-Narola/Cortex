"""The tools Cortex offers to MCP clients, and how each one runs.

Handlers get the caller from the credentials, so no argument can name another
tenant. A handler that only reads the database is a plain function and runs in
a worker thread; the others are async.
"""

from __future__ import annotations

import asyncio
import inspect
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.mcp.application.authentication import Caller
from src.observability.application.audit_service import record_audit
from src.observability.domain.entities import AuditAction
from src.shared.exceptions import NotFoundException, ValidationException

_READERS = ("owner", "admin", "member", "viewer")
_WRITERS = ("owner", "admin", "member")


@dataclass(frozen=True, slots=True)
class Tool:
    description: str
    handler: Callable[..., Any]
    properties: dict[str, dict[str, Any]]
    required: tuple[str, ...] = ()
    roles: tuple[str, ...] = _READERS


def _text(args: dict[str, Any], name: str, max_chars: int) -> str:
    value = args.get(name)
    if not isinstance(value, str) or not value.strip():
        raise ValidationException(message=f"'{name}' must be a non-empty string", code=400)
    if len(value) > max_chars:
        raise ValidationException(message=f"'{name}' must be at most {max_chars} characters", code=400)
    return value


def _uuid(args: dict[str, Any], name: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(args.get(name)))
    except ValueError as exc:
        raise ValidationException(message=f"'{name}' must be a UUID", code=400) from exc


def _int(args: dict[str, Any], name: str, default: int, low: int, high: int) -> int:
    value = args.get(name, default)
    if not isinstance(value, int) or isinstance(value, bool):
        raise ValidationException(message=f"'{name}' must be an integer", code=400)
    return max(low, min(value, high))


async def _search_documents(db: Session, caller: Caller, args: dict[str, Any]) -> dict[str, Any]:
    from src.retrieval.dependencies import search_documents

    items = await search_documents(
        caller.tenant_id,
        _text(args, "query", 2_048),
        limit=_int(args, "limit", 5, 1, 20),
        usage_db=db,
    )
    db.commit()  # usage events
    return {"items": items}


async def _ask_knowledge_base(db: Session, caller: Caller, args: dict[str, Any]) -> dict[str, Any]:
    from src.core.database import AsyncSessionLocal
    from src.core.dependencies import build_answer_query_service
    from src.limits.infrastructure.request_limits import enforce_token_budget

    question = _text(args, "question", 8_000)
    enforce_token_budget(db, caller.tenant_id)
    tokens: list[str] = []
    citations: list[dict[str, Any]] = []
    async with AsyncSessionLocal() as async_db:
        async for event in build_answer_query_service(async_db, db).stream_answer(
            tenant_id=caller.tenant_id,
            # A fresh id matches no stored conversation, so there is no history.
            conversation_id=uuid.uuid4(),
            user_id=caller.user_id or uuid.uuid4(),
            query=question,
        ):
            if event["kind"] == "token":
                tokens.append(event["content"])
            elif event["kind"] == "citation":
                citations.append(event["citation"].to_dict())
    return {"answer": "".join(tokens), "citations": citations}


def _list_documents(db: Session, caller: Caller, args: dict[str, Any]) -> dict[str, Any]:
    from src.ingestion.infrastructure.models import DocumentModel

    docs = db.scalars(
        select(DocumentModel)
        .where(DocumentModel.tenant_id == caller.tenant_id)
        .order_by(DocumentModel.created_at.desc(), DocumentModel.id)
        .offset(_int(args, "offset", 0, 0, 1_000_000))
        .limit(_int(args, "limit", 20, 1, 100))
    )
    return {"documents": [{"id": str(d.id), "title": d.title, "status": d.status} for d in docs]}


def _get_document(db: Session, caller: Caller, args: dict[str, Any]) -> dict[str, Any]:
    from src.ingestion.infrastructure.models import DocumentChunkModel, DocumentModel

    document_id = _uuid(args, "document_id")
    doc = db.get(DocumentModel, document_id)
    if doc is None or doc.tenant_id != caller.tenant_id:
        raise NotFoundException(message="Document not found.", code=404)
    chunks = db.execute(
        select(DocumentChunkModel.chunk_index, DocumentChunkModel.content)
        .where(
            DocumentChunkModel.document_id == document_id,
            DocumentChunkModel.tenant_id == caller.tenant_id,
        )
        .order_by(DocumentChunkModel.chunk_index)
        .limit(_int(args, "max_chunks", 50, 1, 200))
    )
    return {
        "document": {
            "id": str(doc.id),
            "title": doc.title,
            "status": doc.status,
            "mime_type": doc.mime_type,
            "created_at": doc.created_at.isoformat(),
        },
        "chunks": [{"chunk_index": index, "content": content} for index, content in chunks],
    }


async def _upload_document(db: Session, caller: Caller, args: dict[str, Any]) -> dict[str, Any]:
    """Text goes through the same pipeline as a REST upload."""
    import io

    from src.ingestion.application.services import CreateDocumentService
    from src.ingestion.infrastructure.queue import arq_queue
    from src.ingestion.infrastructure.repositories import DocumentRepository
    from src.ingestion.infrastructure.s3_storage import get_s3_storage

    if caller.user_id is None:
        raise ValidationException(message="This API key has no owner to upload as.", code=400)
    title = _text(args, "title", 200)
    content = _text(args, "content", 1_000_000)
    service = CreateDocumentService(DocumentRepository(db), get_s3_storage(), queue=arq_queue)
    doc = await service.execute(
        tenant_id=caller.tenant_id,
        created_by=caller.user_id,
        filename=f"{title}.txt",
        mime_type="text/plain",
        file_obj=io.BytesIO(content.encode("utf-8")),
    )
    record_audit(
        db,
        tenant_id=caller.tenant_id,
        action=AuditAction.DOCUMENT_CREATED,
        actor_user_id=caller.user_id,
        actor_api_key_id=caller.api_key_id,
        resource_type="document",
        resource_id=doc.id,
        metadata={"filename": doc.title, "mime_type": "text/plain", "source": "mcp"},
    )
    db.commit()
    return {"document_id": str(doc.id), "title": doc.title, "status": doc.status.value}


def _graph_search(db: Session, caller: Caller, args: dict[str, Any]) -> dict[str, Any]:
    from src.knowledge_graph.application.query.traversal import GraphSearchService

    found = GraphSearchService(db).search_graph(
        tenant_id=caller.tenant_id, query=_text(args, "query", 2_048)
    )
    return {
        "entities": [
            {"id": str(e.id), "name": e.name, "entity_type": e.entity_type.value}
            for e in found["entities"]
        ],
        "relationships": [
            {
                "id": str(r.id),
                "type": r.relationship_type.value,
                "source_entity_id": str(r.source_entity_id),
                "target_entity_id": str(r.target_entity_id),
            }
            for r in found["relationships"]
        ],
    }


async def _run_agent(db: Session, caller: Caller, args: dict[str, Any]) -> dict[str, Any]:
    from src.core.dependencies import get_agent_executor
    from src.limits.infrastructure.request_limits import enforce_agent_run

    if caller.user_id is None:
        raise ValidationException(message="This API key has no owner to run as.", code=400)
    agent_id = _uuid(args, "agent_id")
    message = _text(args, "message", 16_384)
    enforce_agent_run(db, caller.tenant_id)
    result = await get_agent_executor(db).execute_async(
        tenant_id=caller.tenant_id, agent_id=agent_id, user_id=caller.user_id, message=message
    )
    return {
        "run_id": str(result.run.id),
        "finished": result.finished,
        "output": result.run.output,
        "stop_reason": result.stop_reason,
    }


def _get_agent_run(db: Session, caller: Caller, args: dict[str, Any]) -> dict[str, Any]:
    from src.agents.application.services import GetAgentRunService, serialise_run

    return serialise_run(
        GetAgentRunService(db).execute(tenant_id=caller.tenant_id, run_id=_uuid(args, "run_id"))
    )


TOOLS: dict[str, Tool] = {
    "search_documents": Tool(
        "Search the workspace's documents by meaning and keywords. Returns the best passages.",
        _search_documents,
        {
            "query": {"type": "string", "description": "What to look for"},
            "limit": {"type": "integer", "default": 5, "minimum": 1, "maximum": 20},
        },
        ("query",),
    ),
    "ask_knowledge_base": Tool(
        "Answer a question from the workspace's documents, with citations.",
        _ask_knowledge_base,
        {"question": {"type": "string", "description": "A question in plain language"}},
        ("question",),
    ),
    "list_documents": Tool(
        "List the workspace's documents, newest first.",
        _list_documents,
        {
            "limit": {"type": "integer", "default": 20, "minimum": 1, "maximum": 100},
            "offset": {"type": "integer", "default": 0, "minimum": 0},
        },
    ),
    "get_document": Tool(
        "Get one document's details and text.",
        _get_document,
        {
            "document_id": {"type": "string", "description": "Document UUID"},
            "max_chunks": {"type": "integer", "default": 50, "minimum": 1, "maximum": 200},
        },
        ("document_id",),
    ),
    "upload_document": Tool(
        "Add a text document to the workspace. It is searchable once indexed.",
        _upload_document,
        {
            "title": {"type": "string", "description": "Document title"},
            "content": {"type": "string", "description": "The full text"},
        },
        ("title", "content"),
        _WRITERS,
    ),
    "graph_search": Tool(
        "Find entities and their relationships in the knowledge graph.",
        _graph_search,
        {"query": {"type": "string", "description": "An entity name or topic"}},
        ("query",),
    ),
    "run_agent": Tool(
        "Run one of the workspace's agents on a task and return its answer.",
        _run_agent,
        {
            "agent_id": {"type": "string", "description": "Agent UUID"},
            "message": {"type": "string", "description": "The task"},
        },
        ("agent_id", "message"),
        _WRITERS,
    ),
    "get_agent_run": Tool(
        "Get a past agent run: its steps, tool calls and output.",
        _get_agent_run,
        {"run_id": {"type": "string", "description": "Agent run UUID"}},
        ("run_id",),
    ),
}


def list_tools(role: str) -> list[dict[str, Any]]:
    return [
        {
            "name": name,
            "description": tool.description,
            "inputSchema": {
                "type": "object",
                "properties": tool.properties,
                "required": list(tool.required),
            },
        }
        for name, tool in TOOLS.items()
        if role in tool.roles
    ]


async def call_tool(db: Session, caller: Caller, name: str, args: dict[str, Any]) -> dict[str, Any]:
    tool = TOOLS[name]
    result: dict[str, Any]
    if inspect.iscoroutinefunction(tool.handler):
        result = await tool.handler(db, caller, args)
    else:
        result = await asyncio.to_thread(tool.handler, db, caller, args)
    return result


__all__ = ["TOOLS", "call_tool", "list_tools"]
