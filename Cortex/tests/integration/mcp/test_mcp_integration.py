"""The MCP endpoint speaks the protocol a standard client expects."""

from __future__ import annotations

import json
import uuid

import pytest
from fastapi.testclient import TestClient

from src.core.dependencies import get_db
from src.identity.infrastructure.models import UserModel
from src.identity.infrastructure.security import create_access_token
from src.main import app
from src.mcp.application import tools
from src.shared.exceptions import ValidationException


@pytest.fixture
def send(db_session, tenant_id, user_id):
    app.dependency_overrides[get_db] = lambda: db_session
    token = create_access_token(
        str(user_id), extra_claims={"tenant_id": str(tenant_id), "role": "owner"}
    )
    client = TestClient(app, headers={"Authorization": f"Bearer {token}"})

    def send(method, params=None, **message):
        body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}} | message
        return client.post("/api/v1/mcp", json=body)

    yield send
    app.dependency_overrides.clear()


def _call(send, name, **arguments):
    return send("tools/call", {"name": name, "arguments": arguments}).json()


@pytest.mark.parametrize(
    ("asked", "answered"), [("2025-03-26", "2025-03-26"), ("1.0.0", "2025-06-18")]
)
def test_initialize_negotiates_the_version(send, asked, answered):
    result = send("initialize", {"protocolVersion": asked}).json()["result"]
    assert result["protocolVersion"] == answered
    assert set(result["capabilities"]) == {"tools", "resources", "prompts"}
    assert result["serverInfo"]["name"] == "Cortex"


def test_notifications_get_202_and_no_body(send):
    response = send("notifications/initialized", id=None)
    assert (response.status_code, response.content) == (202, b"")


@pytest.mark.parametrize(
    ("method", "params", "code"),
    [
        ("nope", {}, -32601),
        ("tools/call", {"name": "nope"}, -32602),
        ("prompts/get", {"name": "nope"}, -32602),
        ("prompts/get", {"name": "explain_topic"}, -32602),
        ("prompts/get", {"name": "explain_topic", "arguments": ["x"]}, -32602),
        ("resources/read", {"uri": "cortex://graph/entity/" + "-" * 36}, -32002),
        ("resources/read", {"uri": "file:///etc/passwd"}, -32002),
        ("resources/read", {"uri": f"cortex://knowledge/document/{uuid.uuid4()}"}, -32002),
    ],
)
def test_protocol_errors(send, method, params, code):
    body = send(method, params).json()
    assert body["error"]["code"] == code and "result" not in body


def test_lists_and_reads(send, db_session, tenant_id):
    listed = send("tools/list").json()["result"]["tools"]
    assert {t["name"] for t in listed} == set(tools.TOOLS)
    assert all(t["inputSchema"]["type"] == "object" for t in listed)
    assert send("resources/templates/list").json()["result"]["resourceTemplates"]

    (resource,) = send("resources/list").json()["result"]["resources"]
    (content,) = send("resources/read", {"uri": resource["uri"]}).json()["result"]["contents"]
    assert json.loads(content["text"])["tenant_id"] == str(tenant_id)

    prompt = send("prompts/get", {"name": "explain_topic", "arguments": {"topic": "{x}"}}).json()
    assert "'{x}'" in prompt["result"]["messages"][0]["content"]["text"]


def test_tool_result_and_tool_errors(send, monkeypatch):
    ok = _call(send, "list_documents")["result"]
    assert json.loads(ok["content"][0]["text"]) == ok["structuredContent"] == {"documents": []}

    bad = _call(send, "get_document", document_id="x")["result"]
    assert bad["isError"] and "UUID" in bad["content"][0]["text"]

    async def crash(*_args, **_kwargs):
        raise RuntimeError("password=hunter2")

    monkeypatch.setattr("src.retrieval.dependencies.search_documents", crash)
    crashed = _call(send, "search_documents", query="q")["result"]
    assert crashed["isError"] and "hunter2" not in crashed["content"][0]["text"]


def test_viewer_sees_and_runs_only_read_tools(send, db_session):
    db_session.query(UserModel).update({"role": "viewer"})
    db_session.commit()
    names = {t["name"] for t in send("tools/list").json()["result"]["tools"]}
    assert names == {n for n, t in tools.TOOLS.items() if "viewer" in t.roles}
    assert _call(send, "upload_document", title="x", content="y")["error"]["code"] == -32602


def test_int_arguments_are_clamped_and_typed():
    assert tools._int({"limit": 10_000}, "limit", 5, 1, 20) == 20
    with pytest.raises(ValidationException):
        tools._int({"limit": "5"}, "limit", 5, 1, 20)
