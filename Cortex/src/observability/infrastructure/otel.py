"""OpenTelemetry tracing, on only when ``OTEL_EXPORTER_OTLP_ENDPOINT`` is set.

Without it no SDK is installed, and every span in the code is a free no-op. The
SDK reads its own standard ``OTEL_*`` variables (endpoint, headers, sampler).
"""

from __future__ import annotations

import logging
import os

from opentelemetry import trace

from src.core.config import settings

logger = logging.getLogger(__name__)

get_tracer = trace.get_tracer


def configure_tracing(component: str) -> None:
    """``component`` is ``api`` or ``worker``. Call once per process."""
    if not os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT"):
        logger.info("Tracing is off: OTEL_EXPORTER_OTLP_ENDPOINT is not set.")
        return
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
    from opentelemetry.instrumentation.redis import RedisInstrumentor
    from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
    from opentelemetry.sdk.resources import Resource
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor

    from src.core.database import _async_engine, engine

    provider = TracerProvider(
        resource=Resource.create(
            {
                "service.name": f"cortex-{component}",
                "service.version": settings.APP_VERSION,
                "deployment.environment": settings.ENVIRONMENT,
            }
        )
    )
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
    SQLAlchemyInstrumentor().instrument(engines=[engine, _async_engine.sync_engine])
    RedisInstrumentor().instrument()
    HTTPXClientInstrumentor().instrument()
    logger.info("Tracing is on.")


def shutdown_tracing() -> None:
    """Send the spans that are still buffered."""
    shutdown = getattr(trace.get_tracer_provider(), "shutdown", None)
    if shutdown:
        shutdown()


__all__ = ["configure_tracing", "get_tracer", "shutdown_tracing"]
