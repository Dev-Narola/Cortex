"""Chooses the embedding model.

The worker (passages) and search (questions) must use the same one, because vectors
of different models cannot be compared. So both call ``build_embedding_provider``.
"""

from __future__ import annotations

from src.core.config import settings


def build_embedding_provider():
    from src.embedding.infrastructure.providers.openai import OpenAIEmbeddingProvider

    provider = (settings.EMBEDDING_PROVIDER or "openai").lower()
    if provider == "openai":
        return OpenAIEmbeddingProvider()
    if provider == "nvidia":
        if not settings.NVIDIA_API_KEY:
            raise ValueError("EMBEDDING_PROVIDER=nvidia requires NVIDIA_API_KEY to be set.")
        return OpenAIEmbeddingProvider(
            api_key=settings.NVIDIA_API_KEY,
            base_url=settings.NVIDIA_BASE_URL,
            model=settings.NVIDIA_EMBEDDING_MODEL,
            # These models have a fixed size.
            supports_dimensions=False,
            nim=True,
        )
    raise ValueError(
        f"Unknown embedding provider: {settings.EMBEDDING_PROVIDER!r}. "
        "Supported: 'openai', 'nvidia'."
    )


__all__ = ["build_embedding_provider"]
