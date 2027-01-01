"""
Live Postgres + pgvector checks (run in CI after ``alembic upgrade head``;
``pytest -m live_infra``). They exercise what SQLite can't: the migrated
schema, halfvec HNSW search, the tsvector trigger, and the audit trigger.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import DBAPIError

import src.models  # noqa: F401 - fills Base.metadata
from src.conversation.domain.entities import Conversation, Message
from src.conversation.infrastructure.repositories import (
    ConversationMessageRepository,
    ConversationRepository,
)
from src.core.database import AsyncSessionLocal, Base, SessionLocal
from src.identity.infrastructure.models import TenantModel, UserModel
from src.identity.infrastructure.security import hash_password
from src.ingestion.infrastructure.models import EMBEDDING_DIM, DocumentChunkModel, DocumentModel
from src.retrieval.application.query.hybrid_search import HybridSearchService
from src.retrieval.application.query.rerank_service import RerankerService
from src.retrieval.infrastructure.query.full_text_search_repository import FullTextSearchRepository
from src.retrieval.infrastructure.query.vector_search_repository import VectorSearchRepository
from src.retrieval.infrastructure.reranker import IdentityReranker

pytestmark = pytest.mark.live_infra


def _unit(i: int) -> list[float]:
    v = [0.0] * EMBEDDING_DIM
    v[i] = 1.0
    return v


@pytest.fixture
def db():
    s = SessionLocal()
    yield s
    s.rollback()
    s.close()


def _tenant(db) -> tuple[uuid.UUID, uuid.UUID]:
    now = datetime.now(UTC)
    t = TenantModel(name="T", slug=f"t-{uuid.uuid4().hex[:12]}", created_at=now, updated_at=now)
    db.add(t)
    db.flush()
    u = UserModel(
        tenant_id=t.id,
        email=f"{uuid.uuid4().hex[:8]}@x.com",
        password_hash=hash_password("x-test-password"),
        role="owner",
        created_at=now,
        updated_at=now,
    )
    db.add(u)
    db.commit()
    return t.id, u.id


def _chunk(db, tenant_id, user_id, content, embedding) -> uuid.UUID:
    now = datetime.now(UTC)
    d = DocumentModel(
        tenant_id=tenant_id,
        created_by=user_id,
        title=content[:20],
        source_type="upload",
        status="indexed",
        mime_type="text/plain",
        storage_uri="s3://b/k",
        created_at=now,
    )
    db.add(d)
    db.flush()
    c = DocumentChunkModel(
        document_id=d.id,
        tenant_id=tenant_id,
        content=content,
        chunk_index=0,
        token_count=5,
        chunk_metadata={},
        created_at=now,
        embedding=embedding,
    )
    db.add(c)
    db.commit()
    return c.id


def test_schema_is_at_head(db):
    emb = db.execute(text(
        "select format_type(atttypid, atttypmod) from pg_attribute "
        "where attrelid = 'document_chunks'::regclass and attname = 'embedding'"
    )).scalar_one()
    assert emb == f"halfvec({EMBEDDING_DIM})"


def test_migrations_made_every_column_of_the_models(db):
    """Other tests build the schema from the models, so only this one sees a gap."""
    inspector = inspect(db.get_bind())
    missing, too_short = [], []
    for table in Base.metadata.sorted_tables:
        real = {c["name"]: c["type"] for c in inspector.get_columns(table.name)}
        for column in table.columns:
            if column.name not in real:
                missing.append(str(column))
            elif (have := getattr(real[column.name], "length", None)) and have < (
                getattr(column.type, "length", None) or 0
            ):
                too_short.append(str(column))
    assert (missing, too_short) == ([], [])


def test_a_chat_answer_is_saved_with_its_sources(db):
    tenant_id, user_id = _tenant(db)
    chat = ConversationRepository(db).create(
        Conversation.create(tenant_id=tenant_id, user_id=user_id, title="t")
    )
    messages, source = ConversationMessageRepository(db), uuid.uuid4()
    messages.append(
        Message.create(
            conversation_id=chat.id,
            tenant_id=tenant_id,
            role="assistant",
            content="A [1].",
            retrieved_chunk_ids=[source],
            model_name="m",
        )
    )
    db.commit()
    db.expire_all()
    [saved] = messages.list_for_conversation(chat.id, tenant_id=tenant_id)
    assert (saved.retrieved_chunk_ids, saved.model_name) == ([source], "m")


def test_audit_log_is_append_only(db):
    tenant_id, _ = _tenant(db)
    row_id = db.execute(text(
        "insert into audit_log (id, tenant_id, action, metadata_json, created_at) "
        "values (:id, :t, 'document_accessed', '{}', now()) returning id"
    ), {"id": uuid.uuid4(), "t": tenant_id}).scalar_one()
    db.commit()
    for stmt in ("update audit_log set action = 'x' where id = :id",
                 "delete from audit_log where id = :id"):
        with pytest.raises(DBAPIError, match="append-only"):
            db.execute(text(stmt), {"id": row_id})
        db.rollback()


async def test_hybrid_search_is_tenant_scoped_and_ranked(db):
    a, a_user = _tenant(db)
    b, b_user = _tenant(db)
    hit = _chunk(db, a, a_user, "pgvector stores halfvec embeddings", _unit(0))
    _chunk(db, a, a_user, "bananas are yellow fruit", _unit(1))
    _chunk(db, a, a_user, "chunk still being embedded pgvector", None)
    secret = _chunk(db, b, b_user, "pgvector secret of tenant b", _unit(0))

    embed = AsyncMock()
    embed.embed_query = AsyncMock(return_value=_unit(0))
    async with AsyncSessionLocal() as s:
        svc = HybridSearchService(
            query_embed_service=embed,
            vector_repo=VectorSearchRepository(s),
            fts_repo=FullTextSearchRepository(s),
            reranker=RerankerService(IdentityReranker()),
            use_cache=False,
        )
        results = await svc.search(a, "pgvector embeddings")

    ids = [r.chunk_id for r in results]
    assert ids[0] == hit  # top in both vector and keyword lists
    assert secret not in ids and all(r.tenant_id == a for r in results)


async def test_keyword_search_answers_a_question_not_just_exact_words(db):
    """No chunk holds every word of the question; the closest one must still come first."""
    tenant, user = _tenant(db)
    hit = _chunk(db, tenant, user, "Transient errors are retried with backoff", None)
    _chunk(db, tenant, user, "Bananas are yellow", None)
    _chunk(db, tenant, user, "Jobs are listed on the dashboard", None)
    async with AsyncSessionLocal() as s:
        results = await FullTextSearchRepository(s).search_by_keyword(
            tenant, "How are transient ingestion errors retried by background jobs?"
        )
    assert [r.chunk_id for r in results][0] == hit
    assert all("Bananas" not in r.content for r in results)


async def test_vector_search_finds_a_small_tenant_behind_a_big_one(db):
    """Every nearest neighbour belongs to another tenant; the filter must not empty the result."""
    big, big_user = _tenant(db)
    small, small_user = _tenant(db)
    now = datetime.now(UTC)
    d = DocumentModel(
        tenant_id=big, created_by=big_user, title="big", source_type="upload", status="indexed",
        mime_type="text/plain", created_at=now,
    )
    db.add(d)
    db.flush()
    db.add_all([
        DocumentChunkModel(
            document_id=d.id, tenant_id=big, content=f"big {i}", chunk_index=i, token_count=1,
            chunk_metadata={}, created_at=now, embedding=_unit(0),
        )
        for i in range(300)
    ])
    db.commit()
    mine = _chunk(db, small, small_user, "the small tenant's only chunk", _unit(1))
    async with AsyncSessionLocal() as s:
        # Make the planner use the HNSW index, as it does on a large table.
        await s.execute(text("SET LOCAL enable_seqscan = off"))
        await s.execute(text("SET LOCAL enable_bitmapscan = off"))
        await s.execute(text("SET LOCAL enable_sort = off"))
        results = await VectorSearchRepository(s).search_by_vector(small, _unit(0), limit=5)
    assert [r.chunk_id for r in results] == [mine]
