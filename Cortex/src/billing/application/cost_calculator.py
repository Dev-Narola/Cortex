"""Turns token counts into a cost in USD, with the prices from ``pricing``."""

from __future__ import annotations

from typing import Any

from src.billing.application.pricing import (
    DEFAULT_RATES,
    PRICING_VERSION,
    ModelRate,
    load_pricing,
    rate_for,
)

__all__ = ["CostCalculator", "DEFAULT_RATES", "ModelRate", "PRICING_VERSION"]


class CostCalculator:
    """
    Estimates the cost of one model call.

    ``pricing`` is used as it is. Without it, the prices are ``rates`` (or the
    defaults) plus the ones from the environment.
    """

    def __init__(
        self,
        rates: dict[str, ModelRate] | None = None,
        *,
        pricing: dict[str, Any] | None = None,
    ) -> None:
        if pricing is not None:
            self._pricing: dict[str, Any] = pricing
        else:
            self._pricing = load_pricing(rates=rates)

    @property
    def rates(self) -> dict[str, ModelRate]:
        """A copy of the price list in use."""
        return dict(self._pricing["rates"])

    @property
    def rate_version(self) -> str:
        """The version of the price list; stored on every usage event."""
        return str(self._pricing.get("version", PRICING_VERSION))

    def estimate(
        self,
        *,
        event_type: str,
        model: str | None = None,
        input_tokens: int = 0,
        output_tokens: int = 0,
    ) -> float:
        """Return the cost in USD, rounded to 6 decimals.

        An unknown model costs 0: a missing price must not fail the call.
        """
        rate = rate_for(self._pricing, model)
        cost = 0.0
        if event_type == "completion":
            cost += (input_tokens / 1000.0) * rate.input_per_1k
            cost += (output_tokens / 1000.0) * rate.output_per_1k
        elif event_type == "embedding":
            cost += (input_tokens / 1000.0) * rate.input_per_1k
        return round(cost, 6)
