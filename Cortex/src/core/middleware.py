"""HTTP middleware: request ids, request logs and metrics, tracing spans, and
the client address behind nginx.
"""

from __future__ import annotations

import ipaddress
import time
import uuid
from collections.abc import Awaitable, Callable

import structlog
from fastapi import Request, Response
from opentelemetry.trace import StatusCode
from starlette.middleware.base import BaseHTTPMiddleware

from src.observability.infrastructure.metrics import (
    HTTP_REQUEST_DURATION_SECONDS,
    HTTP_REQUESTS_TOTAL,
)
from src.observability.infrastructure.otel import get_tracer

_log = structlog.get_logger("cortex.http")
_tracer = get_tracer("cortex.http")

_REQUEST_ID_HEADER = "X-Request-ID"


def _new_request_id() -> str:
    return uuid.uuid4().hex


def _coerce_inbound_request_id(raw: str | None) -> str | None:
    """Return the client's request id, or ``None`` if it is missing or not usable.

    No spaces and at most 128 characters, so that a client cannot flood the logs.
    """
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned or len(cleaned) > 128 or any(
        ch.isspace() for ch in cleaned
    ):
        return None
    return cleaned


def _count(request: Request, status_code: int, start: float) -> float:
    """Count the finished request and return how many milliseconds it took. Call it
    after routing: the route is not known before."""
    seconds = time.perf_counter() - start
    labels = (request.method, _route_template(request), str(status_code))
    HTTP_REQUESTS_TOTAL.labels(*labels).inc()
    HTTP_REQUEST_DURATION_SECONDS.labels(*labels).observe(seconds)
    return seconds * 1000.0


class LoggingMiddleware(BaseHTTPMiddleware):
    """Give the request an X-Request-ID (the client's, if valid), put it on every
    log line and on the response, and log and count the finished request."""

    async def dispatch(
        self, request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        inbound = _coerce_inbound_request_id(
            request.headers.get(_REQUEST_ID_HEADER)
        )
        request_id = inbound or _new_request_id()
        request.state.request_id = request_id

        structlog.contextvars.bind_contextvars(request_id=request_id)

        start = time.perf_counter()

        try:
            response = await call_next(request)
        except Exception as exc:
            _log.exception(
                "request_failed",
                method=request.method,
                route=_route_template(request),
                duration_ms=round(_count(request, 500, start), 2),
                error_type=type(exc).__name__,
            )
            structlog.contextvars.clear_contextvars()
            raise

        response.headers[_REQUEST_ID_HEADER] = request_id
        _log.info(
            "request_completed",
            method=request.method,
            route=_route_template(request),
            status_code=response.status_code,
            duration_ms=round(_count(request, response.status_code, start), 2),
        )

        structlog.contextvars.clear_contextvars()
        return response


class TracingMiddleware(BaseHTTPMiddleware):
    """Wrap each HTTP request in a server span, named as OpenTelemetry's HTTP
    conventions say, so standard dashboards read it."""

    async def dispatch(
        self, request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        with _tracer.start_as_current_span(
            request.method,
            attributes={
                "http.method": request.method,
                "http.scheme": request.url.scheme,
                "http.user_agent": request.headers.get("user-agent", ""),
                "net.peer.ip": request.client.host if request.client else "",
            },
        ) as span:
            try:
                response = await call_next(request)
            except Exception as exc:
                span.set_status(StatusCode.ERROR, str(exc))
                raise
            route_template = _route_template(request)
            span.update_name(f"{request.method} {route_template}")
            span.set_attribute("http.route", route_template)
            span.set_attribute("http.status_code", response.status_code)
            if response.status_code >= 500:
                span.set_status(StatusCode.ERROR, "HTTP 5xx")
            return response


def _route_template(request: Request) -> str:
    """Return the declared route (``/documents/{document_id}``), or ``unmatched``.

    Metrics use it as a label. The real path would add a new series per document.
    """
    route = request.scope.get("route")
    if route is not None and getattr(route, "path", None):
        return str(route.path)
    return "unmatched"


def _ip_matches_trusted(value: str, trusted: list[str]) -> bool:
    """``trusted`` holds addresses and CIDR ranges. Invalid entries are skipped."""
    try:
        addr = ipaddress.ip_address(value)
    except ValueError:
        return False
    for entry in trusted:
        try:
            if addr == ipaddress.ip_address(entry):
                return True
        except ValueError:
            pass
        try:
            if addr in ipaddress.ip_network(entry, strict=False):
                return True
        except ValueError:
            continue
    return False


class ProxyHeadersMiddleware:
    """Take the client address and scheme from ``X-Forwarded-For`` and
    ``X-Forwarded-Proto``.

    Only a trusted peer is believed. Otherwise any client could choose the address
    that login limits and the audit log see. The first address in the header is
    used, so the proxy must overwrite the header, not append to it. WebSocket
    connections are passed on unchanged.
    """

    def __init__(self, app, *, trusted_hosts: list[str]) -> None:
        self.app = app
        # An empty list means: trust only this machine.
        self.trusted_hosts = trusted_hosts or ["127.0.0.1"]

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        client = scope.get("client")
        peer_ip = client[0] if client else None
        trusted = peer_ip is not None and _ip_matches_trusted(
            peer_ip, self.trusted_hosts
        )

        if trusted:
            headers = dict(scope.get("headers") or [])
            xff = headers.get(b"x-forwarded-for")
            if xff:
                try:
                    leftmost = xff.decode("latin-1").split(",")[0].strip()
                except Exception:  # noqa: BLE001 - never let middleware break the request
                    leftmost = ""
                if leftmost:
                    scope["client"] = (leftmost, client[1] if client else 0)

            xfp = headers.get(b"x-forwarded-proto")
            if xfp:
                try:
                    scheme = xfp.decode("latin-1").split(",")[0].strip().lower()
                except Exception:  # noqa: BLE001
                    scheme = ""
                if scheme in ("http", "https"):
                    scope["scheme"] = scheme

        await self.app(scope, receive, send)


__all__ = [
    "LoggingMiddleware",
    "TracingMiddleware",
    "_REQUEST_ID_HEADER",
    "_coerce_inbound_request_id",
    "_route_template",
]
