"""The chat model on NVIDIA NIM, whose API is compatible with OpenAI's.

Reasoning models also send ``reasoning_content``. It is ignored: only ``content`` is
the answer.
"""

from __future__ import annotations

from src.conversation.infrastructure.llm.openai import OpenAIProvider
from src.core.config import settings


class NVIDIAProvider(OpenAIProvider):
    """``OpenAIProvider`` with the address, key and model of NIM."""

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
        super().__init__(
            # The dummy key lets tests create the client without a real one.
            api_key=api_key or settings.NVIDIA_API_KEY or "dummy-key-for-tests",
            model=model or settings.NVIDIA_MODEL,
            base_url=base_url or settings.NVIDIA_BASE_URL,
            temperature=temperature,
            timeout=timeout,
            max_tokens=max_tokens,
        )
        self.provider = "nvidia"
        if settings.NVIDIA_REASONING_EFFORT:
            self._request_extras = {"reasoning_effort": settings.NVIDIA_REASONING_EFFORT}


__all__ = ["NVIDIAProvider"]
