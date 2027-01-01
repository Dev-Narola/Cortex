"""Prometheus metrics of the API process (the worker serves no HTTP).

Labels take few values (method, route template, model). Ids such as
``tenant_id`` go to traces and ``usage_events``, never to labels.
"""

from __future__ import annotations

from prometheus_client import CollectorRegistry, Counter, Histogram
from prometheus_client.exposition import CONTENT_TYPE_LATEST, generate_latest

REGISTRY = CollectorRegistry(auto_describe=True)

HTTP_REQUESTS_TOTAL = Counter(
    "cortex_http_requests_total",
    "HTTP requests served, labelled by method, route template, and status code.",
    labelnames=("method", "route", "status_code"),
    registry=REGISTRY,
)

HTTP_REQUEST_DURATION_SECONDS = Histogram(
    "cortex_http_request_duration_seconds",
    "HTTP request latency in seconds, labelled by method, route template, and status code.",
    labelnames=("method", "route", "status_code"),
    buckets=(
        0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5,
        1.0, 2.5, 5.0, 10.0, 30.0, 60.0, 120.0, 300.0,
    ),
    registry=REGISTRY,
)

LLM_CALLS_TOTAL = Counter(
    "cortex_llm_calls_total",
    "LLM (or other generative) calls, labelled by provider, model, operation, and status.",
    labelnames=("provider", "model", "operation", "status"),
    registry=REGISTRY,
)

LLM_INPUT_TOKENS_TOTAL = Counter(
    "cortex_llm_input_tokens_total",
    "Input (prompt) tokens consumed by the LLM, by provider, model, and operation.",
    labelnames=("provider", "model", "operation"),
    registry=REGISTRY,
)

LLM_OUTPUT_TOKENS_TOTAL = Counter(
    "cortex_llm_output_tokens_total",
    "Output (completion) tokens produced by the LLM, by provider, model, and operation.",
    labelnames=("provider", "model", "operation"),
    registry=REGISTRY,
)

LLM_COST_TOTAL = Counter(
    "cortex_llm_cost_total",
    "Estimated cost in USD consumed by the LLM, by provider and model.",
    labelnames=("provider", "model"),
    registry=REGISTRY,
)

AGENT_RUNS_TOTAL = Counter(
    "cortex_agent_runs_total",
    "Finished agent runs, by outcome: completed, stopped or failed.",
    labelnames=("outcome",),
    registry=REGISTRY,
)

EMBEDDING_CALLS_TOTAL = Counter(
    "cortex_embedding_calls_total",
    "Embedding calls, labelled by provider, model, and outcome.",
    labelnames=("provider", "model", "outcome"),
    registry=REGISTRY,
)

EMBEDDING_TOKENS_TOTAL = Counter(
    "cortex_embedding_tokens_total",
    "Input tokens sent to the embedding model, by provider and model.",
    labelnames=("provider", "model"),
    registry=REGISTRY,
)

EMBEDDING_VECTORS_TOTAL = Counter(
    "cortex_embedding_vectors_total",
    "Number of vectors produced by embedding calls, by provider and model.",
    labelnames=("provider", "model"),
    registry=REGISTRY,
)

USAGE_RECORDING_FAILURES_TOTAL = Counter(
    "cortex_usage_recording_failures_total",
    "Model calls whose cost could not be saved: the usage report is too low.",
    labelnames=("event_type", "provider", "model"),
    registry=REGISTRY,
)

AUDIT_RECORDING_FAILURES_TOTAL = Counter(
    "cortex_audit_recording_failures_total",
    "Actions that could not be written to the audit log: it has a gap.",
    labelnames=("action",),
    registry=REGISTRY,
)


def render_latest() -> tuple[bytes, str]:
    return generate_latest(REGISTRY), CONTENT_TYPE_LATEST
