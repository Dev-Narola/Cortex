"""The background job that turns one indexed document into graph data.

Safe to run again: entities and relationships that exist are reused.
"""

from __future__ import annotations

import logging
import uuid

from arq import Retry

from src.core.config import settings
from src.core.llm import MeteredLLMProvider
from src.knowledge_graph.application.extraction import (
    EntityExtractionService,
    GraphExtractionPipeline,
    LLMExtractionProvider,
    RelationshipExtractionService,
)
from src.knowledge_graph.domain.exceptions import GraphExtractionFailed
from src.observability.application.billable import recorder_for_session

logger = logging.getLogger(__name__)


async def graph_extraction_task(ctx: dict, document_id: str, tenant_id: str) -> dict:
    """Extract the graph of one document.

    ``ctx`` carries ``session_factory`` and ``llm_provider`` from the worker
    startup. A failed extraction is retried, each time after a longer wait.
    """
    tenant = uuid.UUID(tenant_id)
    with ctx["session_factory"]() as session:
        provider = LLMExtractionProvider(
            MeteredLLMProvider(
                ctx["llm_provider"],
                billable=recorder_for_session(session),
                tenant_id=tenant,
                operation="graph_extraction",
            )
        )
        pipeline = GraphExtractionPipeline(
            session, EntityExtractionService(provider), RelationshipExtractionService(provider)
        )
        try:
            result = await pipeline.extract_for_document(
                tenant_id=tenant, document_id=uuid.UUID(document_id)
            )
        except GraphExtractionFailed as exc:
            attempt = ctx.get("job_try", 1)
            if attempt >= settings.ARQ_MAX_TRIES:
                raise
            logger.warning("Graph extraction of %s will be retried: %s", document_id, exc.message)
            raise Retry(defer=60 * attempt) from exc

    return {"document_id": document_id, "tenant_id": tenant_id, "metrics": result.metrics.as_dict()}


__all__ = ["graph_extraction_task"]
