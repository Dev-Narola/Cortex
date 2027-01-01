"""
Unit tests for main application.
"""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.core.middleware import LoggingMiddleware
from src.main import _cors_origins, app, global_exception_handler
from src.observability.infrastructure.metrics import HTTP_REQUESTS_TOTAL


def test_app_create():
    """Test that the app creates successfully."""
    client = TestClient(app)
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "Welcome to Cortex API"}


def _build_isolated_app() -> FastAPI:
    """Production's catch-all handler on an app with one failing route."""
    test_app = FastAPI()
    test_app.add_exception_handler(Exception, global_exception_handler)

    @test_app.get("/boom")
    def _boom() -> None:
        raise RuntimeError("kaboom")

    return test_app


def test_global_exception_handler_returns_500():
    """An unhandled exception produces a 500 with the
    standard ``{code, message, data}`` envelope."""
    client = TestClient(_build_isolated_app(), raise_server_exceptions=False)
    response = client.get("/boom")
    assert response.status_code == 500
    body = response.json()
    assert body == {"code": 500, "message": "Internal Server Error", "data": None}


@pytest.mark.parametrize(
    ("origin", "allowed"), [("https://app.example.com", True), ("https://evil.example", False)]
)
def test_a_500_reaches_only_the_allowed_origins(monkeypatch, origin, allowed):
    """Without the header the browser reports a CORS error and hides the 500."""
    monkeypatch.setattr("src.main._cors_origins", ["https://app.example.com"])
    client = TestClient(_build_isolated_app(), raise_server_exceptions=False)
    headers = client.get("/boom", headers={"Origin": origin}).headers
    assert headers.get("access-control-allow-origin") == (origin if allowed else None)
    assert headers["vary"] == "Origin"


def test_the_browser_may_read_when_to_try_again():
    """Without this header the web app cannot count down after a rate limit."""
    origin = _cors_origins[0]
    headers = TestClient(app).get("/", headers={"Origin": origin}).headers
    assert headers["access-control-expose-headers"] == "Retry-After"


@pytest.mark.parametrize(
    ("method", "path", "body", "status"),
    [("GET", "/nowhere", None, 404), ("POST", "/api/v1/auth/login", {"password": "hunter2"}, 422)],
)
def test_every_error_has_the_same_shape(method, path, body, status):
    response = TestClient(app).request(method, path, json=body)
    error = response.json()
    assert response.status_code == error["code"] == status
    assert set(error) == {"code", "message", "data"} and error["message"]
    assert response.headers["x-request-id"] and "hunter2" not in response.text


def test_a_crash_can_be_found_in_the_logs_and_the_metrics():
    test_app = _build_isolated_app()
    test_app.add_middleware(LoggingMiddleware)
    counter = HTTP_REQUESTS_TOTAL.labels("GET", "/boom", "500")
    before = counter._value.get()
    response = TestClient(test_app, raise_server_exceptions=False).get("/boom")
    assert response.status_code == 500 and response.headers["x-request-id"]
    assert counter._value.get() == before + 1
