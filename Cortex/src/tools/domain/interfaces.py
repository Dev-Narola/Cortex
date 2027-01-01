"""The contract every agent tool fulfils."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any


class BaseTool(ABC):
    """One capability an agent may call. Instances are built per run, already
    bound to the run's tenant: the model never supplies a tenant id."""

    name: str

    @abstractmethod
    def describe(self) -> dict[str, Any]:
        """The function-calling description: ``name``, ``description`` and
        ``parameters`` (a JSON Schema object)."""

    @abstractmethod
    async def execute(self, *args: Any, **kwargs: Any) -> Any:
        """Run with the model's arguments; return something JSON-serialisable.

        An exception is not fatal: the agent loop hands it to the model as an
        error result.
        """


__all__ = ["BaseTool"]
