"""``EmbeddingProvider`` for OpenAI and OpenAI-compatible APIs (NVIDIA NIM)."""

from __future__ import annotations

import hashlib
import logging

from openai import APIError as _OpenAIAPIError
from openai import (
    APIStatusError,
    AsyncOpenAI,
    AuthenticationError,
    BadRequestError,
)

from src.core.cache import get_cache, set_cache
from src.core.config import settings
from src.embedding.domain.errors import PermanentEmbeddingError, TransientEmbeddingError
from src.embedding.domain.ports import EmbeddingProvider

logger = logging.getLogger(__name__)


# ``code`` of the errors: the HTTP status the API answers with.
_BAD_REQUEST = 400
_UNAVAILABLE = 503


class OpenAIEmbeddingProvider(EmbeddingProvider):
    """Turns text into vectors with an OpenAI-compatible API.

    Every vector must have ``dimensions`` values, the width of the database column.
    Set ``supports_dimensions=False`` for a model with a fixed size: the length is
    then checked, but not requested.
    """

    def __init__(
        self,
        *,
        api_key: str | None = None,
        base_url: str | None = None,
        model: str | None = None,
        dimensions: int | None = None,
        supports_dimensions: bool = True,
        timeout: float | None = None,
        max_retries: int | None = None,
        use_cache: bool = True,
        nim: bool = False,
    ) -> None:
        self.model = model or settings.EMBEDDING_MODEL
        self.dimensions = dimensions or settings.EMBEDDING_DIMENSIONS
        self.supports_dimensions = supports_dimensions
        self.use_cache = use_cache
        # Some NIM models need to know if a text is a question or a passage.
        # ``truncate=END`` lets the server cut a text that is too long.
        self.nim = nim
        self.provider = "nvidia" if nim else "openai"
        # Usage that the provider reported for the last call; None after a cache hit.
        self.last_usage = None
        client_kwargs: dict = {
            "api_key": api_key or settings.OPENAI_API_KEY or "dummy-key-for-tests",
            "timeout": timeout if timeout is not None else settings.EMBEDDING_TIMEOUT,
            "max_retries": max_retries if max_retries is not None else settings.EMBEDDING_MAX_RETRIES,
        }
        if base_url:
            client_kwargs["base_url"] = base_url
        self._client = AsyncOpenAI(**client_kwargs)

    async def embed_text(self, text: str) -> list[float]:
        if not text or not text.strip():
            raise PermanentEmbeddingError(
                "Cannot embed empty or whitespace-only text.",
                code=_BAD_REQUEST,
            )
        vectors = await self.embed_batch([text], input_type="query")
        return vectors[0]

    async def embed_batch(self, texts: list[str], *, input_type: str = "passage") -> list[list[float]]:
        self.last_usage = None
        if not texts:
            return []

        for t in texts:
            if not isinstance(t, str) or not t.strip():
                raise PermanentEmbeddingError(
                    "Cannot embed empty or whitespace-only text in a batch.",
                    code=_BAD_REQUEST,
                )

        # Only questions are cached. Passage vectors are already in Postgres, and
        # a few large uploads would fill Redis, which also holds the job queue.
        key = None
        if self.use_cache and input_type == "query" and len(texts) == 1:
            digest = hashlib.sha256(texts[0].encode("utf-8")).hexdigest()
            key = f"emb:{self.model}:query:{digest}"
            cached = await get_cache(key)
            if cached:
                return [cached]
        vectors = await self._call_provider(texts, input_type=input_type)
        if key:
            await set_cache(key, vectors[0], ttl_seconds=settings.EMBEDDING_CACHE_TTL_SECONDS)
        return vectors

    async def _call_provider(self, texts: list[str], *, input_type: str = "passage") -> list[list[float]]:
        create_kwargs: dict = {
            "model": self.model,
            "input": texts,
        }
        if self.nim:
            create_kwargs["extra_body"] = {"input_type": input_type, "truncate": "END"}
        if self.supports_dimensions:
            create_kwargs["dimensions"] = self.dimensions
        try:
            response = await self._client.embeddings.create(**create_kwargs)
        except AuthenticationError as exc:
            raise PermanentEmbeddingError(
                f"OpenAI authentication failed: {exc}",
                code=_BAD_REQUEST,
            ) from exc
        except BadRequestError as exc:
            raise PermanentEmbeddingError(
                f"OpenAI rejected the request (bad input / model / dimensions): {exc}",
                code=_BAD_REQUEST,
            ) from exc
        except APIStatusError as exc:
            # A 404/410 (retired model) or 403 never heals by retrying.
            permanent = exc.status_code < 500 and exc.status_code not in (408, 409, 429)
            error = PermanentEmbeddingError if permanent else TransientEmbeddingError
            raise error(
                f"Embedding API returned {exc.status_code}: {exc}",
                code=_BAD_REQUEST if permanent else _UNAVAILABLE,
            ) from exc
        except _OpenAIAPIError as exc:
            raise TransientEmbeddingError(
                f"OpenAI unknown API error: {exc}",
                code=_UNAVAILABLE,
            ) from exc
        except Exception as exc:  # noqa: BLE001
            raise TransientEmbeddingError(
                f"Unexpected embedding error: {exc}",
                code=_UNAVAILABLE,
            ) from exc

        sorted_data = sorted(response.data, key=lambda d: d.index)
        vectors: list[list[float]] = [list(d.embedding) for d in sorted_data]

        # Never cut a vector to fit: for most models that makes it meaningless.
        expected = self.dimensions
        for v in vectors:
            if len(v) != expected:
                raise PermanentEmbeddingError(
                    f"Provider returned vector of length {len(v)}, "
                    f"expected {expected} (model={self.model!r}). "
                    f"Check EMBEDDING_DIMENSIONS.",
                    code=_UNAVAILABLE,
                )
        self.last_usage = getattr(response, "usage", None)
        return vectors
