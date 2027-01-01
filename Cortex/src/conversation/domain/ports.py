"""What the conversation context needs from a language model."""

from __future__ import annotations

from collections.abc import AsyncGenerator, Sequence
from typing import NamedTuple, Protocol

from src.conversation.domain.entities import Message


class PromptMessage(NamedTuple):
    """One prompt turn. Unlike a stored ``Message``, its length is not capped."""

    role: str
    content: str


class LLMProvider(Protocol):
    async def complete(
        self,
        messages: Sequence[Message | PromptMessage],
        model: str | None = None,
        temperature: float | None = None,
    ) -> str:
        ...

    def stream(
        self,
        messages: Sequence[Message | PromptMessage],
        model: str | None = None,
        temperature: float | None = None,
    ) -> AsyncGenerator[str, None]:
        ...
