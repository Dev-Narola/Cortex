"""The usage event: one paid action of a tenant."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import Enum
from typing import ClassVar


class EventType(str, Enum):
    """What can be billed. The table's CHECK constraint has the same list."""

    EMBEDDING = "embedding"
    COMPLETION = "completion"
    RERANK = "rerank"
    STORAGE = "storage"
    REQUEST = "request"


class UnitType(str, Enum):
    """What ``units`` counts. ``units`` is for things without a unit of their own,
    such as reranked candidates."""

    TOKENS = "tokens"
    BYTES = "bytes"
    UNITS = "units"
    REQUESTS = "requests"


@dataclass(eq=False)
class UsageEvent:
    """
    One paid action. Units, cost (USD) and token counts are never negative.

    ``resource_id`` is any id that helps to explain the cost, such as a
    conversation id.
    """

    tenant_id: uuid.UUID
    event_type: EventType | str
    units: float
    unit_type: UnitType | str
    cost: float
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    provider: str | None = None
    model: str | None = None
    resource_id: str | None = None
    # Kept next to ``units``, whose meaning depends on ``unit_type``.
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    # The price list that gave ``cost``.
    pricing_version: str | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    _COST_MIN: ClassVar[float] = 0.0
    _UNITS_MIN: ClassVar[float] = 0.0

    def __post_init__(self) -> None:
        if not isinstance(self.tenant_id, uuid.UUID):
            raise ValueError("UsageEvent.tenant_id must be a UUID")
        if not isinstance(self.units, (int, float)) or self.units < 0:
            raise ValueError("UsageEvent.units must be non-negative")
        if not isinstance(self.cost, (int, float)) or self.cost < 0:
            raise ValueError("UsageEvent.cost must be non-negative")
        if not isinstance(self.input_tokens, int) or self.input_tokens < 0:
            raise ValueError("UsageEvent.input_tokens must be a non-negative int")
        if not isinstance(self.output_tokens, int) or self.output_tokens < 0:
            raise ValueError("UsageEvent.output_tokens must be a non-negative int")
        if not isinstance(self.total_tokens, int) or self.total_tokens < 0:
            raise ValueError("UsageEvent.total_tokens must be a non-negative int")
        # ``total_tokens`` is not checked against input + output: some providers
        # count differently.

        # Plain strings are accepted too.
        if isinstance(self.event_type, str):
            try:
                self.event_type = EventType(self.event_type)
            except ValueError as exc:
                raise ValueError(
                    f"UsageEvent.event_type must be one of: "
                    f"{[e.value for e in EventType]}"
                ) from exc
        if isinstance(self.unit_type, str):
            try:
                self.unit_type = UnitType(self.unit_type)
            except ValueError as exc:
                raise ValueError(
                    f"UsageEvent.unit_type must be one of: "
                    f"{[u.value for u in UnitType]}"
                ) from exc


__all__ = ["EventType", "UnitType", "UsageEvent"]
