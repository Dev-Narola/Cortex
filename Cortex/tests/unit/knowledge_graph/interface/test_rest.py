"""
Unit tests for Knowledge Graph REST API router.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from src.core.dependencies import get_db
from src.identity.infrastructure.models import UserModel
from src.identity.infrastructure.security import create_access_token
from src.ingestion.infrastructure.models import DocumentModel
from src.ingestion.infrastructure.queue import get_arq_queue
from src.knowledge_graph.domain.entities import GraphEntity, GraphRelationship
from src.knowledge_graph.domain.value_objects import EntityType, RelationshipType
from src.knowledge_graph.infrastructure.repositories import (
    GraphEntityRepository,
    GraphRelationshipRepository,
)
from src.main import app


@pytest.fixture
def client(db_session, tenant_id, user_id):
    """TestClient authenticated as the tenant owner."""
    token = create_access_token(
        str(user_id),
        extra_claims={"tenant_id": str(tenant_id), "role": "owner"},
    )
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as test_client:
        test_client.headers = {"Authorization": f"Bearer {token}"}
        yield test_client
    app.dependency_overrides.clear()


def test_get_entities_empty(client, tenant_id):
    response = client.get("/api/v1/graph/entities")
    assert response.status_code == 200
    data = response.json()
    # The route returns the canonical paginated shape
    # directly: ``{"items": [...], "total": N, "limit": L, "offset": O}``.
    # The test asserts against that shape (not the
    # ``BaseAppException`` envelope, which is only
    # used for error responses).
    assert data["items"] == []
    assert data["total"] == 0


def test_get_entities_with_data(client, db_session, tenant_id):
    entity_repo = GraphEntityRepository(db_session)
    entity_repo.create(
        GraphEntity.create(tenant_id=tenant_id, name="Cortex", entity_type=EntityType.PROJECT)
    )
    db_session.commit()

    response = client.get("/api/v1/graph/entities")
    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 1
    assert items[0]["name"] == "Cortex"


def test_get_entity_by_id(client, db_session, tenant_id):
    entity_repo = GraphEntityRepository(db_session)
    e = entity_repo.create(
        GraphEntity.create(tenant_id=tenant_id, name="FastAPI", entity_type=EntityType.TECHNOLOGY)
    )
    db_session.commit()

    response = client.get(f"/api/v1/graph/entities/{e.id}")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == str(e.id)
    assert data["name"] == "FastAPI"


def test_get_entity_not_found(client, tenant_id):
    missing_id = uuid.uuid4()
    response = client.get(f"/api/v1/graph/entities/{missing_id}")
    assert response.status_code == 404


def test_search_graph(client, db_session, tenant_id):
    entity_repo = GraphEntityRepository(db_session)
    entity_repo.create(
        GraphEntity.create(tenant_id=tenant_id, name="PostgreSQL", entity_type=EntityType.TECHNOLOGY)
    )
    db_session.commit()

    # The route parameter is ``query=``, not ``q=``.
    response = client.get("/api/v1/graph/search", params={"query": "Postgre"})
    assert response.status_code == 200
    data = response.json()
    assert "entities" in data
    assert len(data["entities"]) == 1


def test_get_path(client, db_session, tenant_id):
    entity_repo = GraphEntityRepository(db_session)
    rel_repo = GraphRelationshipRepository(db_session)

    e1 = entity_repo.create(
        GraphEntity.create(tenant_id=tenant_id, name="A", entity_type=EntityType.CONCEPT)
    )
    e2 = entity_repo.create(
        GraphEntity.create(tenant_id=tenant_id, name="B", entity_type=EntityType.CONCEPT)
    )
    rel_repo.create(
        GraphRelationship.create(
            tenant_id=tenant_id,
            source_entity_id=e1.id,
            target_entity_id=e2.id,
            relationship_type=RelationshipType.USES,
        )
    )
    db_session.commit()

    # The route parameters are ``source=`` and ``target=``,
    # not ``start_id=`` / ``end_id=``.
    response = client.get(
        "/api/v1/graph/path", params={"source": str(e1.id), "target": str(e2.id)}
    )
    assert response.status_code == 200
    data = response.json()
    assert data is not None
    assert data["depth"] == 1


def test_extract_queues_a_job_for_an_existing_document(client, db_session, tenant_id, user_id):
    queue = AsyncMock()
    app.dependency_overrides[get_arq_queue] = lambda: queue
    assert client.post(f"/api/v1/graph/extract/{uuid.uuid4()}").status_code == 404
    queue.enqueue.assert_not_awaited()

    document = DocumentModel(
        id=uuid.uuid4(), tenant_id=tenant_id, created_by=user_id, title="d", source_type="upload",
        status="indexed", mime_type="text/plain", storage_uri="s3://bucket/key", created_at=datetime.now(UTC),
    )
    db_session.add(document)
    db_session.commit()
    response = client.post(f"/api/v1/graph/extract/{document.id}")
    assert response.status_code == 202, response.json()
    queue.enqueue.assert_awaited_once()

    db_session.get(UserModel, user_id).role = "member"
    db_session.commit()
    assert client.post(f"/api/v1/graph/extract/{document.id}").status_code == 403


def _two_related(db_session, tenant_id):
    entity_repo = GraphEntityRepository(db_session)
    a = entity_repo.create(GraphEntity.create(tenant_id=tenant_id, name="Cortex", entity_type=EntityType.CONCEPT))
    b = entity_repo.create(GraphEntity.create(tenant_id=tenant_id, name="Postgres", entity_type=EntityType.TECHNOLOGY))
    GraphRelationshipRepository(db_session).create(
        GraphRelationship.create(
            tenant_id=tenant_id, source_entity_id=a.id, target_entity_id=b.id,
            relationship_type=RelationshipType.USES,
        )
    )
    db_session.commit()
    return a, b


def test_list_relationships_serializes(client, db_session, tenant_id):
    # Regression: the serializer read a field relationships don't have (500).
    a, b = _two_related(db_session, tenant_id)
    response = client.get("/api/v1/graph/relationships")
    assert response.status_code == 200
    (rel,) = response.json()["items"]
    assert rel["source_entity_id"] == str(a.id) and rel["target_entity_id"] == str(b.id)
    assert rel["source_chunk_id"] is None


def test_search_graph_includes_relationships(client, db_session, tenant_id):
    _two_related(db_session, tenant_id)
    response = client.get("/api/v1/graph/search", params={"query": "Cortex"})
    assert response.status_code == 200
    assert all(r["source_chunk_id"] is None for r in response.json()["relationships"])
