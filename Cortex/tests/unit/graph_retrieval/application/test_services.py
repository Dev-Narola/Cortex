"""
Unit tests for GraphRetrievalService — hybrid retrieval combining
Knowledge Graph facts with vector search results.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from src.core.database import Base
from src.graph_retrieval.application.services import GraphRetrievalService
from src.knowledge_graph.domain.entities import GraphEntity, GraphRelationship
from src.knowledge_graph.domain.value_objects import EntityType, RelationshipType
from src.knowledge_graph.infrastructure.repositories import (
    GraphEntityRepository,
    GraphRelationshipRepository,
)


@pytest.fixture
def engine():
    eng = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(eng)
    yield eng
    Base.metadata.drop_all(eng)
    eng.dispose()


@pytest.fixture
def db_session(engine):
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = Session()
    from src.identity.infrastructure.models import TenantModel, UserModel

    tenant = TenantModel(
        id=uuid.uuid4(),
        name="RetCo",
        slug="retco",
        plan="free",
        settings={},
        is_active=True,
        created_at=datetime.now(UTC),
        updated_at=datetime.now(UTC),
    )
    user = UserModel(
        id=uuid.uuid4(),
        tenant_id=tenant.id,
        email="ret@retco.com",
        password_hash="x",
        role="owner",
        is_active=True,
        full_name="Retriever",
        created_at=datetime.now(UTC),
        updated_at=datetime.now(UTC),
    )
    session.add_all([tenant, user])
    session.commit()
    yield session
    session.close()


@pytest.fixture
def tenant_id(db_session):
    from src.identity.infrastructure.models import TenantModel

    return db_session.query(TenantModel).first().id


def _seed_entities(db_session, tenant_id):
    """Create a few entities and a relationship."""
    entity_repo = GraphEntityRepository(db_session)
    rel_repo = GraphRelationshipRepository(db_session)

    fastapi = entity_repo.create(
        GraphEntity.create(tenant_id=tenant_id, name="FastAPI", entity_type=EntityType.TECHNOLOGY)
    )
    cortex = entity_repo.create(
        GraphEntity.create(tenant_id=tenant_id, name="Cortex", entity_type=EntityType.PROJECT)
    )
    rel = rel_repo.create(
        GraphRelationship.create(
            tenant_id=tenant_id,
            source_entity_id=cortex.id,
            target_entity_id=fastapi.id,
            relationship_type=RelationshipType.USES,
            confidence=0.95,
        )
    )
    db_session.commit()
    return fastapi, cortex, rel


def test_finds_entities_by_word_and_names_both_ends_of_a_fact(db_session, tenant_id):
    _seed_entities(db_session, tenant_id)
    service = GraphRetrievalService(db_session)
    # Only FastAPI is in the question; Cortex must still appear by name, not id.
    facts = service.facts(tenant_id=tenant_id, query="Who relies on FastAPI?")
    assert facts == ["Cortex USES FastAPI (confidence: 0.95)"]


def test_no_match_and_other_tenants_give_no_facts(db_session, tenant_id):
    _seed_entities(db_session, tenant_id)
    service = GraphRetrievalService(db_session)
    assert service.facts(tenant_id=tenant_id, query="") == []
    assert service.facts(tenant_id=uuid.uuid4(), query="FastAPI") == []


def test_a_long_message_does_not_become_hundreds_of_queries(db_session, tenant_id, monkeypatch):
    service = GraphRetrievalService(db_session)
    asked = []
    monkeypatch.setattr(service._search, "search_entities", lambda **kw: asked.append(kw) or [])
    service.find_entities(tenant_id=tenant_id, query=" ".join(f"word{i}" for i in range(500)))
    assert len(asked) == 21
