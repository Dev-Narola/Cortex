"""
The model behind agents and graph extraction: one abstract ``generate`` with
tool calling, and one adapter for OpenAI-compatible APIs (OpenAI, NVIDIA NIM).
"""

from __future__ import annotations

import json
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from src.core.config import settings

if TYPE_CHECKING:
    from src.observability.application.billable import BillableRecorder


@dataclass(frozen=True, slots=True)
class ToolCallRequest:
    """One tool call that the model asked for. The tool's answer must carry the
    same ``id``."""

    id: str
    name: str
    arguments: dict[str, Any]


@dataclass(frozen=True, slots=True)
class LLMResult:
    """One answer of the model.

    ``finish_reason`` is ``"stop"`` for a final answer, ``"tool_calls"`` when the
    model wants tools, and ``"length"`` when ``max_tokens`` cut the answer short.
    """

    output: str
    tool_calls: tuple[ToolCallRequest, ...] = ()
    finish_reason: str = "stop"
    prompt_tokens: int = 0
    completion_tokens: int = 0


class LLMProvider(ABC):
    """What agents and graph extraction need from a model."""

    @abstractmethod
    async def generate(
        self,
        *,
        model: str,
        system: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        temperature: float = 0.2,
        max_tokens: int = 1024,
    ) -> LLMResult:
        """Ask the model once.

        ``messages`` and ``tools`` use the OpenAI chat shape. Without ``tools`` the
        model can only answer with text.
        """


def _parse_arguments(raw: Any) -> dict[str, Any]:
    """The model writes this JSON and sometimes gets it wrong. ``{}`` makes the
    tool call fail with a message the model can act on."""
    try:
        parsed = json.loads(raw) if isinstance(raw, str) else raw
    except json.JSONDecodeError:
        return {}
    return parsed if isinstance(parsed, dict) else {}


class OpenAILLMProvider(LLMProvider):
    """Any OpenAI-compatible chat completions API."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        base_url: str | None = None,
        default_model: str | None = None,
        reasoning_effort: str | None = None,
    ) -> None:
        # Imported here so tests that stub the provider don't load the SDK.
        from openai import AsyncOpenAI

        self._client = AsyncOpenAI(
            api_key=api_key or settings.OPENAI_API_KEY,
            base_url=base_url,
            timeout=settings.LLM_TIMEOUT,
        )
        self.default_model = default_model or settings.LLM_MODEL
        self._extra = {"reasoning_effort": reasoning_effort} if reasoning_effort else {}

    async def generate(
        self,
        *,
        model: str,
        system: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        temperature: float = 0.2,
        max_tokens: int = 1024,
    ) -> LLMResult:
        payload: dict[str, Any] = {
            "model": model or self.default_model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": [{"role": "system", "content": system}, *messages],
            **self._extra,
        }
        if tools:
            payload["tools"] = [{"type": "function", "function": t} for t in tools]

        response = await self._client.chat.completions.create(**payload)
        choice = response.choices[0]
        usage = response.usage
        return LLMResult(
            output=choice.message.content or "",
            tool_calls=tuple(
                ToolCallRequest(
                    id=call.id,
                    name=call.function.name,
                    arguments=_parse_arguments(call.function.arguments),
                )
                for call in choice.message.tool_calls or ()
            ),
            finish_reason=str(choice.finish_reason or "stop"),
            prompt_tokens=usage.prompt_tokens if usage else 0,
            completion_tokens=usage.completion_tokens if usage else 0,
        )


class MeteredLLMProvider(LLMProvider):
    """Records the tokens of every call as usage of one tenant."""

    def __init__(
        self,
        inner: LLMProvider,
        *,
        billable: BillableRecorder,
        tenant_id: uuid.UUID,
        operation: str,
    ) -> None:
        self._inner = inner
        self._billable = billable
        self._tenant_id = tenant_id
        self._operation = operation

    async def generate(self, *, model: str, **kwargs: Any) -> LLMResult:
        result = await self._inner.generate(model=model, **kwargs)
        self._billable.record_completion(
            tenant_id=self._tenant_id,
            model=model or getattr(self._inner, "default_model", ""),
            input_tokens=result.prompt_tokens,
            output_tokens=result.completion_tokens,
            operation=self._operation,
            provider=settings.LLM_PROVIDER.lower(),
        )
        return result


__all__ = [
    "LLMProvider",
    "LLMResult",
    "MeteredLLMProvider",
    "OpenAILLMProvider",
    "ToolCallRequest",
]
