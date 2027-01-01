"""Records every paid model call: a usage event with its cost, plus metrics.

Never raises: the model call has already succeeded, so a failed record is
logged and counted (``cortex_usage_recording_failures_total``) instead.
Never logs prompts, answers or document text.
"""

from __future__ import annotations

import logging
import uuid

from sqlalchemy.orm import Session

from src.billing.application.usage_service import UsageService
from src.billing.domain.entities import EventType, UnitType
from src.observability.infrastructure.metrics import (
    EMBEDDING_CALLS_TOTAL,
    EMBEDDING_TOKENS_TOTAL,
    EMBEDDING_VECTORS_TOTAL,
    LLM_CALLS_TOTAL,
    LLM_COST_TOTAL,
    LLM_INPUT_TOKENS_TOTAL,
    LLM_OUTPUT_TOKENS_TOTAL,
    USAGE_RECORDING_FAILURES_TOTAL,
)

logger = logging.getLogger(__name__)


class BillableRecorder:
    def __init__(self, usage_service: UsageService) -> None:
        self._usage = usage_service

    def record_embedding(
        self,
        *,
        tenant_id: uuid.UUID,
        model: str,
        input_tokens: int,
        vectors_produced: int,
        provider: str,
        resource_id: str | None = None,
    ) -> None:
        EMBEDDING_CALLS_TOTAL.labels(provider=provider, model=model, outcome="success").inc()
        EMBEDDING_TOKENS_TOTAL.labels(provider=provider, model=model).inc(input_tokens)
        EMBEDDING_VECTORS_TOTAL.labels(provider=provider, model=model).inc(vectors_produced)
        self._record(
            EventType.EMBEDDING,
            tenant_id=tenant_id,
            units=float(input_tokens),
            unit_type=UnitType.TOKENS,
            provider=provider,
            model=model,
            resource_id=resource_id,
            input_tokens=input_tokens,
        )

    def record_completion(
        self,
        *,
        tenant_id: uuid.UUID,
        model: str,
        input_tokens: int,
        output_tokens: int,
        provider: str,
        operation: str = "chat",
        outcome: str = "success",
        conversation_id: str | None = None,
    ) -> None:
        labels = {"provider": provider, "model": model, "operation": operation}
        LLM_CALLS_TOTAL.labels(**labels, status=outcome).inc()
        LLM_INPUT_TOKENS_TOTAL.labels(**labels).inc(input_tokens)
        LLM_OUTPUT_TOKENS_TOTAL.labels(**labels).inc(output_tokens)
        cost = self._record(
            EventType.COMPLETION,
            tenant_id=tenant_id,
            units=float(input_tokens + output_tokens),
            unit_type=UnitType.TOKENS,
            provider=provider,
            model=model,
            resource_id=conversation_id,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
        )
        LLM_COST_TOTAL.labels(provider=provider, model=model).inc(cost)

    def _record(self, event_type: EventType, *, provider: str, model: str, **event) -> float:
        try:
            return self._usage.record(
                event_type=event_type, provider=provider, model=model, **event
            ).cost
        except Exception:  # noqa: BLE001 - see the module docstring
            USAGE_RECORDING_FAILURES_TOTAL.labels(
                event_type=event_type.value, provider=provider, model=model or "unknown"
            ).inc()
            logger.exception("Failed to record a %s usage event (%s)", event_type.value, model)
            return 0.0


def recorder_for_session(session: Session) -> BillableRecorder:
    """A recorder that writes usage events through ``session`` (caller commits)."""
    from src.billing.infrastructure.repositories import UsageEventSqlRepository

    return BillableRecorder(UsageService(UsageEventSqlRepository(session)))


__all__ = ["BillableRecorder", "recorder_for_session"]
