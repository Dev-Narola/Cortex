"""The background worker. Run it with ``python -m arq src.worker.WorkerSettings``."""

import logging

from arq import cron
from arq.connections import RedisSettings
from arq.worker import func

from src.core.config import settings
from src.core.logging import configure_logging
from src.ingestion.workers.dependencies import get_db_session
from src.ingestion.workers.tasks import (
    EMBED_TIMEOUT_SECONDS,
    embed_chunks_task,
    fail_stuck_documents,
    ingest_document_task,
)
from src.knowledge_graph.infrastructure.workers import graph_extraction_task
from src.observability.infrastructure.otel import (
    configure_tracing,
    shutdown_tracing,
)

logger = logging.getLogger(__name__)


class WorkerSettings:
    """Settings that arq reads. ``tasks._fail_or_retry`` decides what is retried."""

    # Graph extraction shares this process: a second worker does not fit the 1 GB
    # server.
    functions = [
        ingest_document_task,
        func(embed_chunks_task, timeout=EMBED_TIMEOUT_SECONDS),
        # Up to 60 model calls in a row. Not longer: after a killed worker every
        # job waits for the largest of these limits before it runs again.
        func(graph_extraction_task, timeout=900),
    ]
    cron_jobs = [cron(fail_stuck_documents, minute={5, 35}, run_at_startup=True)]

    redis_settings = RedisSettings.from_dsn(settings.REDIS_URL)

    # Limits the load on the database and object storage.
    max_jobs: int = settings.ARQ_MAX_JOBS

    job_timeout: int = settings.ARQ_JOB_TIMEOUT_SECONDS

    # Arq itself retries only on ``Retry`` or a cancelled job.
    retry_jobs: bool = True

    # Includes the first run.
    max_tries: int = settings.ARQ_MAX_TRIES

    # Seconds.
    keep_result: int = settings.ARQ_KEEP_RESULT_SECONDS

    # The worker renews its health key this often and the container healthcheck
    # reads it, so a dead worker shows as unhealthy after about a minute.
    health_check_interval: int = 60

    @staticmethod
    async def on_startup(ctx: dict) -> None:
        configure_logging()
        from src.core.config import validate_runtime_settings

        validate_runtime_settings()
        configure_tracing(component="worker")

        logger.info("Ingestion worker started. Initializing Redis...")

        from src.core.redis_client import init_redis
        await init_redis()

        # graph_extraction_task reads these from ctx.
        from src.core.dependencies import get_llm_provider

        ctx["session_factory"] = get_db_session
        ctx["llm_provider"] = get_llm_provider()

    @staticmethod
    async def on_shutdown(ctx: dict) -> None:
        logger.info("Ingestion worker shutting down. Cleaning up connections...")

        from src.core.redis_client import close_redis
        await close_redis()

        from src.core.database import engine
        engine.dispose()

        shutdown_tracing()
