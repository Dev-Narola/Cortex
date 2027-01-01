"""Database engines and sessions: one sync, one async.

Most repositories are sync. Document search is async.
``expire_on_commit`` is off in both, so objects stay readable after a commit. An
async session could not reload them from a plain attribute access.
"""

from __future__ import annotations

import logging
import re
from collections.abc import AsyncGenerator, Generator
from typing import Any, cast

from sqlalchemy import CursorResult, Executable, create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings

logger = logging.getLogger(__name__)

# Fail fast on an unreachable database instead of the OS TCP timeout (minutes).
# lock_timeout: a statement waiting on a row lock fails after 30 s instead of
# hanging (a sync call blocked forever freezes an async worker's event loop).
_CONNECT_ARGS = (
    {"connect_timeout": 10, "options": "-c lock_timeout=30000"}
    if settings.DATABASE_URL.startswith("postgresql")
    else {}
)

_sync_engine = create_engine(
    settings.DATABASE_URL,
    connect_args=_CONNECT_ARGS,
    pool_pre_ping=True,
    pool_size=settings.DB_POOL_SIZE,
    max_overflow=settings.DB_MAX_OVERFLOW,
    pool_timeout=settings.DB_POOL_TIMEOUT_SECONDS,
    pool_recycle=settings.DB_POOL_RECYCLE_SECONDS,
)
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=_sync_engine,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


def rows_changed(db: Session, stmt: Executable) -> int:
    """Run an UPDATE or DELETE and return how many rows it touched."""
    return cast(CursorResult, db.execute(stmt)).rowcount


def is_duplicate(exc: IntegrityError) -> bool:
    """True when a unique constraint refused the row, and not a foreign key."""
    return "unique constraint" in str(exc.orig).lower()


def get_db() -> Generator[Session, None, None]:
    """One sync session per request. The caller commits."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _async_url(url: str) -> str:
    """psycopg 3 also has an async mode; psycopg2, the default driver, has none."""
    return re.sub(r"^postgresql(\+psycopg2)?://", "postgresql+psycopg://", url)


_async_engine = create_async_engine(
    _async_url(settings.DATABASE_URL),
    connect_args=_CONNECT_ARGS,
    pool_pre_ping=True,
    pool_size=settings.DB_POOL_SIZE,
    max_overflow=settings.DB_MAX_OVERFLOW,
    pool_timeout=settings.DB_POOL_TIMEOUT_SECONDS,
    pool_recycle=settings.DB_POOL_RECYCLE_SECONDS,
)
AsyncSessionLocal = async_sessionmaker(
    bind=_async_engine,
    class_=AsyncSession,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
)


async def get_async_db() -> AsyncGenerator[AsyncSession, None]:
    """One async session per request. The caller commits or rolls back."""
    async with AsyncSessionLocal() as session:
        yield session


__all__ = [
    "AsyncSessionLocal",
    "Base",
    "SessionLocal",
    "_async_engine",
    "_sync_engine",
    "engine",
    "get_async_db",
    "get_db",
]


# The sync engine under a public name, for tracing and the worker's shutdown.
engine: Any = _sync_engine
