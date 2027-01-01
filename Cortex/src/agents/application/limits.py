"""What stops an agent that does not finish by itself.

``ExecutionGuard`` enforces fixed limits; ``LoopDetector`` notices repeated tool
calls. Neither touches the database or the model.
"""

from __future__ import annotations

import time
from collections import Counter
from dataclasses import dataclass, field

from src.agents.domain.exceptions import AgentExecutionFailed


class ExecutionGuardTripped(AgentExecutionFailed):
    """A limit was reached. The executor saves the run as ``STOPPED``, not failed."""

    def __init__(self, *, reason: str, code: int = 409, data: dict | None = None) -> None:
        super().__init__(
            message=f"execution guard tripped: {reason}",
            code=code,
            data=data or {"reason": reason},
        )


@dataclass(frozen=True, slots=True)
class ExecutionLimits:
    """The limits of one run."""

    max_iterations: int = 10
    max_execution_time_seconds: float = 60.0
    max_tool_calls: int = 20


class ExecutionGuard:
    """Checks one run against its limits; the clock starts when it is created."""

    def __init__(
        self,
        limits: ExecutionLimits,
    ) -> None:
        self._limits = limits
        self._started = time.monotonic()

    @property
    def elapsed(self) -> float:
        return time.monotonic() - self._started

    def check_iteration(self, iteration: int) -> None:
        if iteration > self._limits.max_iterations:
            raise ExecutionGuardTripped(
                reason=f"max_iterations={self._limits.max_iterations} exceeded",
                data={
                    "limit": self._limits.max_iterations,
                    "iteration": iteration,
                    "kind": "iteration",
                },
            )

    def check_tool_calls(self, tool_calls: int) -> None:
        if tool_calls > self._limits.max_tool_calls:
            raise ExecutionGuardTripped(
                reason=f"max_tool_calls={self._limits.max_tool_calls} exceeded",
                data={
                    "limit": self._limits.max_tool_calls,
                    "tool_calls": tool_calls,
                    "kind": "tool_calls",
                },
            )

    def check_elapsed(self) -> None:
        if self.elapsed > self._limits.max_execution_time_seconds:
            raise ExecutionGuardTripped(
                reason=f"max_execution_time_seconds={self._limits.max_execution_time_seconds} exceeded",
                data={
                    "limit": self._limits.max_execution_time_seconds,
                    "elapsed": self.elapsed,
                    "kind": "elapsed",
                },
            )


@dataclass
class LoopDetector:
    """Notices when the agent repeats itself.

    It looks at the last ``window_size`` calls and reports a loop when the same
    sequence of calls appears ``threshold`` times. With the defaults that is a
    pair of calls seen three times in the last six: A A A A A A, or A B A B A B.
    """

    window_size: int = 6
    threshold: int = 3
    # The shortest sequence that counts as a pattern.
    min_pattern_length: int = 2
    _history: list[str] = field(default_factory=list)

    def observe(self, tool_name: str) -> None:
        self._history.append(tool_name)
        if len(self._history) > self.window_size:
            self._history = self._history[-self.window_size:]

    def is_looping(self) -> bool:
        if len(self._history) < self.threshold * self.min_pattern_length:
            return False
        max_pattern = max(
            self.min_pattern_length,
            len(self._history) // self.threshold,
        )
        for length in range(self.min_pattern_length, max_pattern + 1):
            counts: Counter[tuple[str, ...]] = Counter()
            for i in range(len(self._history) - length + 1):
                counts[tuple(self._history[i:i + length])] += 1
            if max(counts.values()) >= self.threshold:
                return True
        return False


__all__ = [
    "ExecutionGuard",
    "ExecutionGuardTripped",
    "ExecutionLimits",
    "LoopDetector",
]
