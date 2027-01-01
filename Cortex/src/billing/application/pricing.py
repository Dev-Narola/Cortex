"""What each model costs.

The defaults are public list prices. ``CORTEX_LLM_COST_<model>_INPUT`` and
``CORTEX_LLM_COST_<model>_OUTPUT`` (USD per 1K tokens) replace them. A usage
event stores its cost and the price version, so a new price never changes the
past (ADR-0023).
"""

from __future__ import annotations

import os
from dataclasses import dataclass, replace
from typing import Any

# Change this together with ``DEFAULT_RATES``; every usage event stores it.
PRICING_VERSION: str = "2026-07-25-defaults"


@dataclass(frozen=True)
class ModelRate:
    """Price in USD per 1K tokens."""

    input_per_1k: float = 0.0
    output_per_1k: float = 0.0


# Public list prices of 2026-07-25.
DEFAULT_RATES: dict[str, ModelRate] = {
    "gpt-4o-mini":           ModelRate(input_per_1k=0.000_15, output_per_1k=0.000_60),
    "gpt-4o":                ModelRate(input_per_1k=0.002_50, output_per_1k=0.010_00),
    "o1-mini":               ModelRate(input_per_1k=0.003_00, output_per_1k=0.012_00),
    "text-embedding-3-small": ModelRate(input_per_1k=0.000_02, output_per_1k=0.0),
    "text-embedding-3-large": ModelRate(input_per_1k=0.000_13, output_per_1k=0.0),
    "claude-3-5-sonnet":     ModelRate(input_per_1k=0.003_00, output_per_1k=0.015_00),
    "claude-3-haiku":        ModelRate(input_per_1k=0.000_25, output_per_1k=0.001_25),
}


def _load_env_overrides(
    base: dict[str, ModelRate],
) -> dict[str, ModelRate]:
    """Return a copy of ``base`` with the prices from the environment.

    A value that is not a number is ignored.
    """
    out: dict[str, ModelRate] = dict(base)
    for key, value in os.environ.items():
        if not key.startswith("CORTEX_LLM_COST_"):
            continue
        parts = key[len("CORTEX_LLM_COST_"):].rsplit("_", 1)
        if len(parts) != 2:
            continue
        model, side = parts
        try:
            rate = float(value)
        except ValueError:
            continue
        current = out.setdefault(model, ModelRate())
        if side == "INPUT":
            current = replace(current, input_per_1k=rate)
        elif side == "OUTPUT":
            current = replace(current, output_per_1k=rate)
        out[model] = current
    return out


def load_pricing(*, rates: dict[str, ModelRate] | None = None) -> dict[str, Any]:
    """Return ``{"version": ..., "rates": ...}``, with the environment's prices applied."""
    base = rates if rates is not None else DEFAULT_RATES
    merged = _load_env_overrides(base)
    return {
        "version": PRICING_VERSION,
        "rates": merged,
    }


def rate_for(pricing: dict[str, Any], model: str | None) -> ModelRate:
    """Return the price of ``model``. An unknown model is free."""
    rates: dict[str, ModelRate] = pricing["rates"]
    return rates.get(model or "", ModelRate())


__all__ = [
    "DEFAULT_RATES",
    "PRICING_VERSION",
    "ModelRate",
    "load_pricing",
    "rate_for",
]
