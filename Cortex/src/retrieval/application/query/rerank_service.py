"""The rerank step of the search. A reranker that fails never fails the search."""

from __future__ import annotations

import logging
import uuid

from src.observability.application.billable import BillableRecorder
from src.retrieval.domain.entities import SearchResult
from src.retrieval.domain.ports import RerankerPort

logger = logging.getLogger(__name__)


class RerankerService:
    """
    Runs the reranker and records its usage.

    When it fails, the documents come back in the order they had, and
    ``last_rerank_succeeded`` is False until the next call.
    """

    def __init__(
        self,
        provider: RerankerPort,
        billable: BillableRecorder | None = None,
    ) -> None:
        self._provider = provider
        self.last_rerank_succeeded: bool = True
        self._billable = billable

    async def rerank(
        self,
        query: str,
        documents: list[SearchResult],
        *,
        tenant_id: uuid.UUID | None = None,
    ) -> list[SearchResult]:
        if not documents:
            self.last_rerank_succeeded = True
            return []
        # A default score, for when the reranker fails.
        for d in documents:
            d.rerank_score = d.fusion_score or d.score
        try:
            result = await self._provider.rerank(query, list(documents))
            self.last_rerank_succeeded = True
            if self._billable is not None and tenant_id is not None:
                usage = getattr(self._provider, "last_usage", None)
                if usage:
                    self._billable.record_completion(
                        tenant_id=tenant_id,
                        model=str(getattr(self._provider, "model", "unknown")),
                        input_tokens=usage.get("prompt_tokens", 0),
                        output_tokens=usage.get("completion_tokens", 0),
                        operation="rerank",
                        provider=str(getattr(self._provider, "provider", "llm")),
                    )
            return result
        except Exception as exc:  # noqa: BLE001 - reranker is best-effort
            logger.warning(
                "Reranker provider raised; falling back to fused order: %s", exc
            )
            self.last_rerank_succeeded = False
            return list(documents)


__all__ = ["RerankerService"]
