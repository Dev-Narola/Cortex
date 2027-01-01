"""Turns a search query into a vector.

Queries and documents must use the same embedding model, or their vectors
cannot be compared. Both get it from ``build_embedding_provider``.
"""

from __future__ import annotations

import asyncio
import logging

from src.core.config import settings
from src.embedding.domain.errors import PermanentEmbeddingError, TransientEmbeddingError
from src.embedding.domain.ports import EmbeddingProvider

logger = logging.getLogger(__name__)


class QueryEmbeddingService:
    """Embeds queries with the injected provider."""

    def __init__(self, provider: EmbeddingProvider) -> None:
        self._provider = provider

    async def embed_query(self, query: str) -> list[float]:
        """
        Return the vector of ``query``.

        Raises ``TransientEmbeddingError`` when a retry can help and
        ``PermanentEmbeddingError`` when it cannot.
        """
        if not query or not query.strip():
            raise PermanentEmbeddingError(
                "Cannot embed an empty or whitespace-only query.",
                code=400,
            )
        try:
            return await asyncio.wait_for(
                self._provider.embed_text(query), settings.QUERY_EMBEDDING_TIMEOUT
            )
        except (TransientEmbeddingError, PermanentEmbeddingError):
            raise
        except TimeoutError as exc:
            raise TransientEmbeddingError(
                f"No answer within {settings.QUERY_EMBEDDING_TIMEOUT} seconds.", code=503
            ) from exc
        except Exception as exc:  # noqa: BLE001 - safety net
            logger.exception("Unexpected error embedding query")
            raise TransientEmbeddingError(
                f"Unexpected provider error: {exc}",
                code=500,
            ) from exc


__all__ = ["QueryEmbeddingService"]
