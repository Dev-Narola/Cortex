"""Log setup for the API and the worker.

``logging.getLogger(...)`` and ``structlog`` lines leave through one handler, so
both carry the time, level, request id and trace id, and both are redacted.
"""

from __future__ import annotations

import logging
import sys
from typing import Any

import structlog
from opentelemetry import trace
from structlog.stdlib import ProcessorFormatter

from src.core.config import settings


def _add_trace_ids(logger: Any, method_name: str, event_dict: dict) -> dict:
    context = trace.get_current_span().get_span_context()
    if context.is_valid:
        event_dict["trace_id"] = f"{context.trace_id:032x}"
        event_dict["span_id"] = f"{context.span_id:016x}"
    return event_dict


def _redact(logger: Any, method_name: str, event_dict: dict) -> dict:
    # Imported late: observability imports settings through this package.
    from src.observability.infrastructure.redaction import redact

    redacted: dict = redact(event_dict)
    return redacted


def build_formatter(*, as_json: bool) -> ProcessorFormatter:
    render: list = (
        [structlog.processors.format_exc_info, _redact, structlog.processors.JSONRenderer()]
        if as_json
        else [_redact, structlog.dev.ConsoleRenderer(colors=sys.stdout.isatty())]
    )
    return ProcessorFormatter(
        foreign_pre_chain=_SHARED,
        processors=[ProcessorFormatter.remove_processors_meta, *render],
    )


_SHARED: list = [
    structlog.contextvars.merge_contextvars,
    structlog.stdlib.add_log_level,
    structlog.stdlib.add_logger_name,
    structlog.stdlib.ExtraAdder(),  # logger.info("...", extra={...})
    structlog.processors.TimeStamper(fmt="iso", utc=True, key="timestamp"),
    _add_trace_ids,
]


def configure_logging() -> None:
    """Safe to call more than once."""
    as_json = settings.LOG_FORMAT == "json" or settings.ENVIRONMENT in ("production", "staging")
    level = logging.DEBUG if settings.DEBUG else logging.INFO
    structlog.configure(
        processors=[*_SHARED, ProcessorFormatter.wrap_for_formatter],
        wrapper_class=structlog.make_filtering_bound_logger(level),
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=True,
    )
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(build_formatter(as_json=as_json))
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level)
    # uvicorn brings its own handlers, whose lines show a WebSocket's ?token=.
    for name in ("uvicorn", "uvicorn.error"):
        logging.getLogger(name).handlers.clear()
        logging.getLogger(name).propagate = True
    # Every TLS and header step of each model call would bury the rest.
    for name in ("httpcore", "openai", "hpack", "botocore", "urllib3"):
        logging.getLogger(name).setLevel(logging.WARNING)


__all__ = ["build_formatter", "configure_logging"]
