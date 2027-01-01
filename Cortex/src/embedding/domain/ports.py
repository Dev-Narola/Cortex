from typing import Protocol


class EmbeddingProvider(Protocol):
    """Turns text into vectors.

    Raises ``TransientEmbeddingError`` if a retry may help, otherwise
    ``PermanentEmbeddingError``.
    """

    async def embed_text(self, text: str) -> list[float]:
        ...

    async def embed_batch(self, texts: list[str]) -> list[list[float]]:
        ...
