"""The messages of the chat WebSocket.

The client sends ``{"type": "message", "content": "..."}``. For each question the
server sends, in this order:

* ``message_start``: ``message_id``, the id that the answer will be stored with;
* ``token``: ``content``, the next piece of the answer;
* ``citation``: one source. The first one belongs to the marker [1], and so on;
* ``message_complete``: the answer is finished.

``error`` has a ``code`` and sometimes a ``message``. A client should ignore types it
does not know, so that new ones can be added.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from typing import Any, Literal

ServerEventType = Literal[
    "message_start",
    "token",
    "citation",
    "message_complete",
    "error",
]

ClientEventType = Literal["message"]


@dataclass
class ServerEnvelope:
    type: ServerEventType
    payload: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {"type": self.type, **self.payload}


def make_message_start(message_id: uuid.UUID | None = None) -> dict[str, Any]:
    return ServerEnvelope(
        type="message_start",
        payload={"message_id": str(message_id or uuid.uuid4())},
    ).to_dict()


def make_token(content: str) -> dict[str, Any]:
    return ServerEnvelope(
        type="token",
        payload={"content": content},
    ).to_dict()


def make_citation(
    *,
    document_id: uuid.UUID,
    chunk_id: uuid.UUID,
    document_title: str,
    chunk_index: int,
    score: float = 0.0,
    excerpt: str | None = None,
) -> dict[str, Any]:
    citation: dict[str, Any] = {
        "document_id": str(document_id),
        "chunk_id": str(chunk_id),
        "document_title": document_title,
        "chunk_index": chunk_index,
        "score": score,
    }
    if excerpt is not None:
        citation["excerpt"] = excerpt
    return ServerEnvelope(
        type="citation",
        payload={"citation": citation},
    ).to_dict()


def make_message_complete(message_id: uuid.UUID) -> dict[str, Any]:
    return ServerEnvelope(
        type="message_complete",
        payload={"message_id": str(message_id)},
    ).to_dict()


def make_error(code: str, message: str | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"code": code}
    if message is not None:
        payload["message"] = message
    return ServerEnvelope(type="error", payload=payload).to_dict()


# Also the composer's maxLength in the web app.
MAX_QUESTION_CHARS = 8_000


def parse_client_message(raw: dict[str, Any]) -> tuple[ClientEventType, dict[str, Any]]:
    """Return ``(type, payload)``. Raises ``ValueError`` if the message is not valid."""
    if not isinstance(raw, dict):
        raise ValueError("client message must be a JSON object")
    t = raw.get("type")
    if t != "message":
        raise ValueError(f"unknown client message type: {t!r}")
    content = raw.get("content")
    if not isinstance(content, str) or not content.strip():
        raise ValueError("'content' must be a non-empty string")
    if len(content) > MAX_QUESTION_CHARS:
        raise ValueError(f"'content' must be at most {MAX_QUESTION_CHARS} characters")
    return "message", {"content": content}


__all__ = [
    "ClientEventType",
    "ServerEnvelope",
    "ServerEventType",
    "make_citation",
    "make_error",
    "make_message_complete",
    "make_message_start",
    "make_token",
    "parse_client_message",
]
