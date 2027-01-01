"""What the tasks need, in one place, so that tests can replace it."""

from sqlalchemy.orm import Session

from src.core.database import SessionLocal
from src.ingestion.infrastructure.attempt_repository import ProcessingAttemptRepository
from src.ingestion.infrastructure.chunk_repository import ChunkRepository
from src.ingestion.infrastructure.parser_registry import parser_registry
from src.ingestion.infrastructure.repositories import DocumentRepository
from src.ingestion.infrastructure.s3_storage import get_s3_storage as get_storage


def get_db_session() -> Session:
    return SessionLocal()


from src.embedding.infrastructure.providers import (  # noqa: E402
    build_embedding_provider as get_embedding_provider,
)

__all__ = [
    "get_db_session",
    "get_storage",
    "parser_registry",
    "ChunkRepository",
    "DocumentRepository",
    "ProcessingAttemptRepository",
    "get_embedding_provider",
]
