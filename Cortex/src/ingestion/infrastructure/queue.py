"""The Arq queue, for the services that hand work to the worker."""

from typing import Any

from arq import ArqRedis, create_pool
from arq.connections import RedisSettings

from src.core.config import settings
from src.ingestion.application.services import QueueClient


class ArqQueue:
    """``QueueClient`` on Arq.

    It connects on the first enqueue, so the API can start while Redis is down.
    """

    def __init__(self) -> None:
        self._pool: ArqRedis | None = None

    async def _get_pool(self) -> ArqRedis:
        if self._pool is None:
            self._pool = await create_pool(RedisSettings.from_dsn(settings.REDIS_URL))
        return self._pool

    async def enqueue(self, task_name: str, **kwargs: Any) -> None:
        pool = await self._get_pool()
        await pool.enqueue_job(task_name, **kwargs)


# One connection pool for all requests.
arq_queue = ArqQueue()


def get_arq_queue() -> QueueClient:
    return arq_queue
