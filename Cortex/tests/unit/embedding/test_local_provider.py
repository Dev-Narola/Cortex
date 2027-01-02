"""The local model itself runs in CI: in the search evaluation and in the built image."""

from __future__ import annotations

import pytest

from src.core.config import Settings, validate_runtime_settings
from src.embedding.infrastructure.providers import local


async def test_only_a_question_gets_the_prefix_and_batches_keep_their_order(monkeypatch):
    calls: list[list[str]] = []

    def fake(texts):
        calls.append(texts)
        return [[float(len(t))] for t in texts]

    monkeypatch.setattr(local, "_embed", fake)
    provider = local.LocalEmbeddingProvider()

    texts = ["a" * n for n in range(1, 7)]
    assert await provider.embed_batch(texts) == [[float(n)] for n in range(1, 7)]
    assert calls == [texts[:4], texts[4:]]

    await provider.embed_text("why?")
    assert calls[-1] == [local._QUESTION + "why?"]


def test_a_provider_that_no_longer_exists_stops_the_start():
    """An old .env still says ``nvidia``: every search would fail on a healthy server."""
    with pytest.raises(RuntimeError, match="nvidia"):
        validate_runtime_settings(Settings(_env_file=None, EMBEDDING_PROVIDER="nvidia"))
