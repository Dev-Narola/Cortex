import json
import logging
import sys
from collections import namedtuple

import pytest
import structlog

from src.core.logging import build_formatter, configure_logging
from src.observability.infrastructure.redaction import REDACTED, redact

JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl"


def test_named_tuples_are_redacted_too():
    Pair = namedtuple("Pair", "user text")
    assert redact(Pair("ann", f"Bearer {JWT}")) == ("ann", f"Bearer {REDACTED}")


@pytest.fixture(autouse=True)
def _clean_context():
    yield
    structlog.contextvars.clear_contextvars()


def _line(message, *args, extra=None, exc_info=None) -> dict:
    logger = logging.getLogger("src.ingestion.workers")
    record = logger.makeRecord(
        logger.name, logging.WARNING, __file__, 1, message, args, exc_info, extra=extra
    )
    return json.loads(build_formatter(as_json=True).format(record))


def test_a_plain_log_call_keeps_level_logger_request_and_extra():
    structlog.contextvars.bind_contextvars(request_id="req-1")
    line = _line("graph.failed %s", "doc", extra={"document_id": "d1"})
    assert line["event"] == "graph.failed doc"
    assert (line["level"], line["logger"]) == ("warning", "src.ingestion.workers")
    assert (line["request_id"], line["document_id"]) == ("req-1", "d1")
    assert "timestamp" in line


def test_an_exception_is_logged_with_its_traceback():
    try:
        raise ValueError("boom")
    except ValueError:
        assert "ValueError: boom" in _line("failed", exc_info=sys.exc_info())["exception"]


def test_credentials_never_reach_the_log():
    line = _line('"WebSocket /ws/chat?token=%s" [accepted]', JWT, extra={"api_key": "abc"})
    assert JWT not in line["event"] and REDACTED in line["event"]
    assert line["api_key"] == REDACTED


@pytest.mark.parametrize(
    "secret",
    ["ctx_" + "a" * 43, "nvapi-" + "b" * 40, "sk-proj-" + "c" * 40, "postgresql://u:hunter2@db/x"],
)
def test_known_key_shapes_are_removed_from_text(secret):
    assert "hunter2" not in redact(f"failed for {secret}")
    assert redact(f"failed for {secret}") != f"failed for {secret}"


def test_ordinary_dotted_names_are_kept():
    assert redact("src.core.cache_helper") == "src.core.cache_helper"


def test_structlog_and_uvicorn_lines_leave_through_the_same_handler(capsys, monkeypatch):
    root = logging.getLogger()
    before = root.handlers[:], root.level
    monkeypatch.setattr("src.core.logging.settings.LOG_FORMAT", "json")
    try:
        configure_logging()
        structlog.get_logger("cortex.http").info("request_completed", status_code=200)
        logging.getLogger("uvicorn.error").info("GET /ws/chat?token=%s", JWT)
    finally:
        root.handlers[:], root.level = before
        structlog.reset_defaults()
    first, second = map(json.loads, capsys.readouterr().out.splitlines())
    assert (first["event"], first["status_code"], first["level"]) == ("request_completed", 200, "info")
    assert second["event"] == f"GET /ws/chat?token={REDACTED}"
