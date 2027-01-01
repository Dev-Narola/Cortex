"""Table of limits for single tenants."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer
from sqlalchemy import Uuid as SAUuid
from sqlalchemy.orm import Mapped, mapped_column

from src.core.database import Base


class TenantLimitsModel(Base):
    """Limits that replace the defaults for one tenant.

    The application only reads this table; a tenant without a row gets the
    defaults and has no token limit.
    """

    __tablename__ = "tenant_limits"

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        SAUuid(as_uuid=True),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        primary_key=True,
    )

    # Zero or less means no limit.
    requests_per_minute: Mapped[int] = mapped_column(
        Integer, nullable=False, default=60
    )
    # Tokens per calendar month (UTC); zero or less means no limit.
    token_limit: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1_000_000
    )
    # Agent runs per hour; zero or less means no limit.
    agent_execution_limit: Mapped[int] = mapped_column(
        Integer, nullable=False, default=100
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )


__all__ = ["TenantLimitsModel"]
