"""The settings of an agent, validated when they are built."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Self

from src.agents.domain.exceptions import InvalidAgentConfiguration


@dataclass(frozen=True, slots=True)
class AgentConfiguration:
    """How the agent loop runs. Bad values raise ``InvalidAgentConfiguration``."""

    # Model calls per run; stops an agent that never finishes.
    max_iterations: int = 10

    temperature: float = 0.2

    # Output limit of one model call, not of the whole run.
    max_tokens: int = 1024

    # ``None`` allows every tool; an empty set allows none.
    allowed_tools: frozenset[str] | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.max_iterations, int) or self.max_iterations <= 0:
            raise InvalidAgentConfiguration(
                message="max_iterations must be a positive integer",
                code=400,
                data={
                    "field": "max_iterations",
                    "value": self.max_iterations,
                    "constraint": "int > 0",
                },
            )

        if not isinstance(self.temperature, (int, float)) or not (0.0 <= float(self.temperature) <= 2.0):
            raise InvalidAgentConfiguration(
                message="temperature must be between 0.0 and 2.0",
                code=400,
                data={
                    "field": "temperature",
                    "value": self.temperature,
                    "constraint": "0.0 <= temperature <= 2.0",
                },
            )

        if not isinstance(self.max_tokens, int) or self.max_tokens <= 0:
            raise InvalidAgentConfiguration(
                message="max_tokens must be a positive integer",
                code=400,
                data={
                    "field": "max_tokens",
                    "value": self.max_tokens,
                    "constraint": "int > 0",
                },
            )

        # Callers may pass a list; a frozenset keeps the object immutable.
        if self.allowed_tools is not None:
            object.__setattr__(
                self,
                "allowed_tools",
                frozenset(self.allowed_tools),
            )

    def to_dict(self) -> dict[str, Any]:
        """The settings as plain data for the ``configuration`` column."""
        return {
            "max_iterations": self.max_iterations,
            "temperature": self.temperature,
            "max_tokens": self.max_tokens,
            "allowed_tools": (
                sorted(self.allowed_tools) if self.allowed_tools is not None else None
            ),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Self:
        """Build from ``to_dict`` data; a missing key gets the default value."""
        allowed = data.get("allowed_tools")
        return cls(
            max_iterations=data.get("max_iterations", 10),
            temperature=float(data.get("temperature", 0.2)),
            max_tokens=data.get("max_tokens", 1024),
            allowed_tools=frozenset(allowed) if allowed is not None else None,
        )


__all__ = ["AgentConfiguration"]
