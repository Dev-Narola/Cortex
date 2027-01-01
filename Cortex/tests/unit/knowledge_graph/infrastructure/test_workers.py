"""The graph extraction job must fail loudly: a provider that rejects every
call used to end as a successful job with an empty graph."""

from __future__ import annotations

import json
import uuid
from contextlib import nullcontext
from datetime import UTC, datetime
from unittest.mock import AsyncMock

import pytest
from arq import Retry
from sqlalchemy import select

from src.billing.infrastructure.models import UsageEventModel
from src.core.config import settings
from src.core.llm import LLMResult
from src.ingestion.infrastructure.models import DocumentChunkModel, DocumentModel
from src.knowledge_graph.domain.exceptions import GraphExtractionFailed
from src.knowledge_graph.infrastructure.models import KGEntityModel
from src.knowledge_graph.infrastructure.workers import (
    graph_extraction_task,
)


@pytest.fixture
def document_id(db_session, tenant_id, user_id):
    now = datetime.now(UTC)
    document = DocumentModel(
        id=uuid.uuid4(),
        tenant_id=tenant_id,
        created_by=user_id,
        title="d",
        source_type="upload",
        status="indexed",
        mime_type="text/plain",
        storage_uri="s3://bucket/key",
        created_at=now,
    )
    db_session.add(document)
    db_session.flush()
    db_session.add(
        DocumentChunkModel(
            id=uuid.uuid4(),
            document_id=document.id,
            tenant_id=tenant_id,
            content="Cortex uses PostgreSQL.",
            chunk_index=0,
            token_count=5,
            chunk_metadata={},
            created_at=now,
        )
    )
    db_session.commit()
    return document.id


def _ctx(db_session, llm, **extra):
    return {"session_factory": lambda: nullcontext(db_session), "llm_provider": llm, **extra}


def _llm(**generate):
    llm = AsyncMock(default_model="m")
    llm.generate = AsyncMock(**generate)
    return llm


@pytest.mark.asyncio
async def test_extracted_entities_are_stored(db_session, tenant_id, document_id):
    reply = json.dumps(
        {"entities": [{"name": "Cortex", "type": "project", "confidence": 0.9}], "relationships": []}
    )
    llm = _llm(return_value=LLMResult(output=reply, finish_reason="stop"))
    result = await graph_extraction_task(
        _ctx(db_session, llm), document_id=str(document_id), tenant_id=str(tenant_id)
    )
    assert result["metrics"]["entities_extracted"] == 1
    assert db_session.scalars(select(KGEntityModel.name)).all() == ["Cortex"]


@pytest.mark.asyncio
async def test_rejected_calls_are_retried_then_fail(db_session, tenant_id, document_id):
    ids = {"document_id": str(document_id), "tenant_id": str(tenant_id)}
    llm = _llm(side_effect=RuntimeError("401 invalid key"))
    with pytest.raises(Retry):
        await graph_extraction_task(_ctx(db_session, llm, job_try=1), **ids)
    with pytest.raises(GraphExtractionFailed):
        await graph_extraction_task(_ctx(db_session, llm, job_try=settings.ARQ_MAX_TRIES), **ids)


@pytest.mark.asyncio
async def test_a_failed_call_is_still_billed(db_session, tenant_id, document_id):
    llm = _llm(return_value=LLMResult(output="no json", finish_reason="stop", prompt_tokens=7))
    with pytest.raises(Retry):
        await graph_extraction_task(
            _ctx(db_session, llm, job_try=1), document_id=str(document_id), tenant_id=str(tenant_id)
        )
    db_session.rollback()  # what closing the worker's session does
    assert db_session.query(UsageEventModel).count() > 0
