"""
Regression tests for the streaming chat WebSocket (audit C3).

The route used to hand an ``AsyncSession`` to the sync identity and
conversation repositories, so authentication always failed and no
message was ever stored (prod: 5 conversations, 0 messages). These
tests drive the real route over a real (SQLite) session; only the
RAG service is faked.
"""

from __future__ import annotations

import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from src.conversation.domain.entities import Citation
from src.conversation.infrastructure.models import ConversationMessageModel
from src.core.database import get_async_db, get_db
from src.main import app
from tests.integration.identity.test_identity_routes import (  # noqa: F401 - fixture
    _register_and_get_token,
    client,
)


class _FakeAnswerService:
    model_name = "fake-model"

    async def stream_answer(self, **_kwargs):
        yield {
            "kind": "citation",
            "citation": Citation(
                document_id=uuid.uuid4(),
                chunk_id=uuid.uuid4(),
                document_title="Doc",
                chunk_index=0,
                score=0.9,
                excerpt="excerpt",
            ),
        }
        yield {"kind": "token", "content": "Hello"}
        yield {"kind": "token", "content": " world [1]"}


@pytest.fixture
def ws_client(client, monkeypatch):  # noqa: F811 - pytest fixture injection
    from src.conversation.interface.websocket import routes

    monkeypatch.setattr(routes, "build_answer_query_service", lambda *_: _FakeAnswerService())
    app.dependency_overrides[get_async_db] = lambda: AsyncMock()
    return client


def _create_conversation(c, token: str) -> str:
    r = c.post(
        "/api/v1/conversations",
        json={"title": "chat"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _frames_until_complete(ws) -> list[dict]:
    frames = []
    while True:
        frame = ws.receive_json()
        frames.append(frame)
        if frame["type"] in ("message_complete", "error"):
            return frames


def test_ws_turn_streams_and_persists_both_messages(ws_client):
    token = _register_and_get_token(ws_client)
    conv_id = _create_conversation(ws_client, token)

    with ws_client.websocket_connect(f"/ws/conversations/{conv_id}?token={token}") as ws:
        ws.send_json({"type": "message", "content": "What is Cortex?"})
        frames = _frames_until_complete(ws)

    types = [f["type"] for f in frames]
    assert types == ["message_start", "token", "token", "citation", "message_complete"]
    assert "".join(f["content"] for f in frames if f["type"] == "token") == "Hello world [1]"

    db = next(app.dependency_overrides[get_db]())
    rows = db.query(ConversationMessageModel).order_by(ConversationMessageModel.created_at).all()
    assert [(r.role, r.content) for r in rows] == [
        ("user", "What is Cortex?"),
        ("assistant", "Hello world [1]"),
    ]


def test_ws_rejects_other_tenants_conversation(ws_client):
    owner_token = _register_and_get_token(ws_client, slug="owner", email="o@x.com")
    conv_id = _create_conversation(ws_client, owner_token)
    other_token = _register_and_get_token(ws_client, slug="other", email="x@y.com")

    with ws_client.websocket_connect(f"/ws/conversations/{conv_id}?token={other_token}") as ws:
        frame = ws.receive_json()
    assert frame["type"] == "error" and frame["code"] == "FORBIDDEN"


def test_ws_rejects_missing_token(ws_client):
    from starlette.websockets import WebSocketDisconnect

    with pytest.raises(WebSocketDisconnect) as exc:
        with ws_client.websocket_connect(f"/ws/conversations/{uuid.uuid4()}") as ws:
            ws.receive_json()
    assert exc.value.code == 4401


@pytest.mark.parametrize("failure", ["raises", "empty"])
def test_ws_failed_answer_sends_a_generic_error_and_keeps_the_socket(ws_client, monkeypatch, failure):
    from src.conversation.interface.websocket import routes

    class _Failing:
        model_name = "fake-model"

        async def stream_answer(self, **_kwargs):
            if failure == "raises":
                raise RuntimeError("connect to postgres:5432 failed")
            yield {"kind": "token", "content": " "}

    monkeypatch.setattr(routes, "build_answer_query_service", lambda *_: _Failing())
    token = _register_and_get_token(ws_client)
    conv_id = _create_conversation(ws_client, token)

    with ws_client.websocket_connect(f"/ws/conversations/{conv_id}?token={token}") as ws:
        for _ in range(2):  # the second turn proves the connection survived the first
            ws.send_json({"type": "message", "content": "hi"})
            error = _frames_until_complete(ws)[-1]
            assert error["code"] == "GENERATION_FAILED"
            assert "postgres" not in str(error)


def _answering(*tokens, then_raise=None):
    class _Service(_FakeAnswerService):
        async def stream_answer(self, **kwargs):
            async for event in super().stream_answer(**kwargs):
                if event["kind"] == "citation":
                    yield event
            for token in tokens:
                yield {"kind": "token", "content": token}
            if then_raise:
                raise then_raise

    return _Service()


def _ask(ws_client, monkeypatch, service):
    from src.conversation.interface.websocket import routes

    monkeypatch.setattr(routes, "build_answer_query_service", lambda *_: service)
    token = _register_and_get_token(ws_client)
    conv_id = _create_conversation(ws_client, token)
    with ws_client.websocket_connect(f"/ws/conversations/{conv_id}?token={token}") as ws:
        ws.send_json({"type": "message", "content": "q"})
        frames = _frames_until_complete(ws)
    db = next(app.dependency_overrides[get_db]())
    return frames, db.query(ConversationMessageModel).filter_by(role="assistant").all()


def test_ws_answer_without_citations_shows_no_sources(ws_client, monkeypatch):
    frames, rows = _ask(ws_client, monkeypatch, _answering("That is not in your documents."))
    assert [f["type"] for f in frames] == ["message_start", "token", "message_complete"]
    assert rows[0].retrieved_chunk_ids == []
    assert str(rows[0].id) == frames[0]["message_id"]


def test_ws_keeps_a_partial_answer(ws_client, monkeypatch):
    frames, rows = _ask(ws_client, monkeypatch, _answering("Half an", then_raise=RuntimeError("x")))
    assert frames[-1]["code"] == "GENERATION_FAILED"
    assert [r.content for r in rows] == ["Half an"]


def test_ws_checks_the_account_on_every_message(ws_client):
    from src.identity.infrastructure.models import UserModel

    token = _register_and_get_token(ws_client)
    conv_id = _create_conversation(ws_client, token)
    with ws_client.websocket_connect(f"/ws/conversations/{conv_id}?token={token}") as ws:
        db = next(app.dependency_overrides[get_db]())
        db.query(UserModel).update({"is_active": False})
        db.commit()
        ws.send_json({"type": "message", "content": "still here?"})
        assert ws.receive_json()["code"] == "UNAUTHORIZED"


@pytest.mark.asyncio
async def test_a_lost_connection_ends_the_stream_before_the_answer_is_saved(monkeypatch):
    """Both use the same database session, the saving in another thread."""
    from starlette.websockets import WebSocketDisconnect

    from src.conversation.interface.websocket import routes

    events: list[str] = []
    monkeypatch.setattr(routes, "_append_and_commit", lambda *a: events.append(f"save {a[2].role}"))

    class _Service(_FakeAnswerService):
        async def stream_answer(self, **_kwargs):
            try:
                yield {"kind": "token", "content": "Half"}
                yield {"kind": "token", "content": " an answer"}
            finally:
                events.append("usage recorded")

    socket = AsyncMock()
    socket.send_json.side_effect = [None, None, WebSocketDisconnect()]
    conversation = SimpleNamespace(id=uuid.uuid4(), tenant_id=uuid.uuid4(), user_id=uuid.uuid4())
    with pytest.raises(WebSocketDisconnect):
        await routes._handle_one_turn(
            websocket=socket,
            db=None,
            answer_service=_Service(),
            conversation=conversation,
            user_content="q",
        )
    assert events == ["save MessageRole.USER", "usage recorded", "save MessageRole.ASSISTANT"]


def test_a_refused_question_gives_the_connection_back(ws_client, monkeypatch):
    from src.conversation.interface.websocket import routes

    sessions = []

    def over_limit(_user_id, _tenant_id, db):
        sessions.append(db)
        db.execute(text("select 1"))
        raise HTTPException(429, {"message": "Too many messages."})

    monkeypatch.setattr(routes, "_check_turn", over_limit)
    token = _register_and_get_token(ws_client)
    conv_id = _create_conversation(ws_client, token)
    with ws_client.websocket_connect(f"/ws/conversations/{conv_id}?token={token}") as ws:
        ws.send_json({"type": "message", "content": "q"})
        assert ws.receive_json()["code"] == "RATE_LIMITED"
        assert not sessions[0].in_transaction()
