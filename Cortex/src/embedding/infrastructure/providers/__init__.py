"""Chooses the embedding model.

The worker (passages) and search (questions) must use the same one, because vectors
of different models cannot be compared. So both call ``build_embedding_provider``.
"""

from __future__ import annotations

from src.core.config import settings
from src.embedding.domain.ports import EmbeddingProvider


def build_embedding_provider() -> EmbeddingProvider:
    provider = settings.EMBEDDING_PROVIDER.lower()
    if provider == "local":
        from src.embedding.infrastructure.providers.local import LocalEmbeddingProvider

        return LocalEmbeddingProvider()
    if provider == "openai":
        from src.embedding.infrastructure.providers.openai import OpenAIEmbeddingProvider

        return OpenAIEmbeddingProvider()
    raise ValueError(
        f"Unknown embedding provider: {settings.EMBEDDING_PROVIDER!r}. Supported: 'local', 'openai'."
    )


__all__ = ["build_embedding_provider"]
