"""The scripts run only against a server, so check here that they still fit the app."""

from unittest.mock import AsyncMock

import pytest

from scripts import canary, run_evals
from src.core.database import get_db
from src.embedding.domain.errors import EmbeddingError
from src.main import app
from tests.integration.identity.test_identity_routes import client  # noqa: F401 - fixture


def test_the_canary_token_opens_the_api(client, monkeypatch):  # noqa: F811
    sessions = app.dependency_overrides[get_db]()
    monkeypatch.setattr(canary, "SessionLocal", lambda: next(sessions))
    headers = {"Authorization": f"Bearer {canary.canary_token()}"}
    assert client.get("/api/v1/documents", headers=headers).status_code == 200


def test_every_search_strategy_can_be_built(monkeypatch):
    monkeypatch.setattr(run_evals, "build_embedding_provider", AsyncMock)
    monkeypatch.setattr(run_evals, "get_reranker_service", AsyncMock)
    strategies = run_evals.build_strategies(None, None, list(run_evals.STRATEGIES), 5)
    assert list(strategies) == list(run_evals.STRATEGIES)


@pytest.mark.asyncio
async def test_an_evaluation_stops_when_embedding_fails(monkeypatch):
    """The app goes on with keyword search; a score from that would be a lie."""
    monkeypatch.setattr(
        run_evals.QueryEmbeddingService, "embed_query", AsyncMock(side_effect=EmbeddingError("429", code=429))
    )
    search = run_evals.build_search(None, run_evals._StrictQueryEmbedding(None), AsyncMock())
    with pytest.raises(RuntimeError, match="query embedding failed"):
        await search.search("tenant", "question", tenant_search_version=1)


def test_a_limited_run_covers_the_whole_set():
    kinds = {row["kind"] for row in run_evals.load_questions(limit=60)}
    assert kinds == {"exact", "paraphrase", "multi", "none"}
