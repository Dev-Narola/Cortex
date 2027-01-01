"""The chat model of OpenAI, or of any API that is compatible with it."""

from __future__ import annotations

import logging
from collections.abc import AsyncGenerator, Sequence
from typing import Any

from openai import AsyncOpenAI

from src.conversation.domain.entities import Message
from src.conversation.domain.ports import LLMProvider, PromptMessage
from src.core.config import settings

logger = logging.getLogger(__name__)


class OpenAIProvider(LLMProvider):
    """Values that are not given come from the settings."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model: str | None = None,
        base_url: str | None = None,
        temperature: float | None = None,
        timeout: float | None = None,
        max_tokens: int | None = None,
    ) -> None:
        self._client = AsyncOpenAI(
            api_key=api_key or settings.OPENAI_API_KEY or "dummy-key-for-tests",
            base_url=base_url,
            timeout=timeout if timeout is not None else settings.LLM_TIMEOUT,
        )
        self.provider = "openai"
        # Extra request parameters, for subclasses.
        self._request_extras: dict[str, Any] = {}
        self.model = model or settings.LLM_MODEL
        self.temperature = (
            temperature if temperature is not None else settings.LLM_TEMPERATURE
        )
        self.max_tokens = max_tokens if max_tokens is not None else settings.LLM_MAX_TOKENS
        # Tokens that the provider reported for the last call, or None. Never estimated.
        self.last_usage: dict | None = None

    async def complete(
        self,
        messages: Sequence[Message | PromptMessage],
        model: str | None = None,
        temperature: float | None = None,
    ) -> str:
        self.last_usage = None  # a failed call must not report the previous one's usage
        response = await self._client.chat.completions.create(
            model=model or self.model,
            messages=self._format(messages),
            temperature=temperature if temperature is not None else self.temperature,
            max_tokens=self.max_tokens,
            **self._request_extras,
        )
        self.last_usage = _usage_dict(getattr(response, "usage", None))
        choice = response.choices[0]
        return (choice.message.content or "").strip()

    async def stream(
        self,
        messages: Sequence[Message | PromptMessage],
        model: str | None = None,
        temperature: float | None = None,
    ) -> AsyncGenerator[str, None]:
        self.last_usage = None
        stream = await self._client.chat.completions.create(
            model=model or self.model,
            messages=self._format(messages),
            temperature=temperature if temperature is not None else self.temperature,
            max_tokens=self.max_tokens,
            stream=True,
            stream_options={"include_usage": True},
            **self._request_extras,
        )
        async for chunk in stream:
            if getattr(chunk, "usage", None):
                self.last_usage = _usage_dict(chunk.usage)
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta
            token = delta.content if delta and delta.content else None
            if token:
                yield token

    @staticmethod
    def _format(messages: Sequence[Message | PromptMessage]) -> list[Any]:
        out: list[Any] = []
        for m in messages:
            role = m.role.value if hasattr(m.role, "value") else str(m.role)
            out.append({"role": role, "content": m.content})
        return out


def _usage_dict(usage) -> dict | None:
    if usage is None:
        return None
    return {
        "prompt_tokens": int(getattr(usage, "prompt_tokens", 0) or 0),
        "completion_tokens": int(getattr(usage, "completion_tokens", 0) or 0),
    }


__all__ = ["OpenAIProvider"]
