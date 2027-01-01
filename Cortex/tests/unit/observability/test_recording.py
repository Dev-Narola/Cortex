"""Usage and audit rows are written after the real work succeeded, so a failed
write must neither raise nor break the caller's transaction."""

import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from src.billing.infrastructure.models import UsageEventModel
from src.core.database import Base
from src.identity.infrastructure.models import TenantModel
from src.observability.application.audit_service import record_audit
from src.observability.application.billable import recorder_for_session
from src.observability.domain.entities import AuditAction
from src.observability.infrastructure.metrics import (
    AUDIT_RECORDING_FAILURES_TOTAL,
    USAGE_RECORDING_FAILURES_TOTAL,
)
from src.observability.infrastructure.models import AuditLogModel


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


def _count(db, model):
    return db.scalar(select(func.count()).select_from(model))


def test_a_model_call_becomes_a_priced_usage_event(db):
    recorder_for_session(db).record_completion(
        tenant_id=uuid.uuid4(), model="gpt-4o-mini", input_tokens=1000, output_tokens=500,
        provider="openai",
    )
    event = db.scalars(select(UsageEventModel)).one()
    assert (event.total_tokens, event.event_type) == (1500, "completion")
    assert event.cost_usd > 0


@pytest.mark.parametrize("table", [UsageEventModel, AuditLogModel])
def test_a_failed_write_is_counted_and_leaves_the_transaction_usable(db, table):
    table.__table__.drop(db.get_bind())
    now = datetime.now(UTC)
    db.add(
        TenantModel(
            id=uuid.uuid4(), name="T", slug="t", plan="free", settings={},
            created_at=now, updated_at=now,
        )
    )
    db.flush()

    if table is UsageEventModel:
        labels = {"event_type": "completion", "provider": "p", "model": "m"}
        counter = USAGE_RECORDING_FAILURES_TOTAL.labels(**labels)
        before = counter._value.get()
        recorder_for_session(db).record_completion(
            tenant_id=uuid.uuid4(), model="m", input_tokens=3, output_tokens=1, provider="p"
        )
    else:
        counter = AUDIT_RECORDING_FAILURES_TOTAL.labels(action=AuditAction.LOGIN_SUCCESS.value)
        before = counter._value.get()
        record_audit(db, tenant_id=uuid.uuid4(), action=AuditAction.LOGIN_SUCCESS)

    assert counter._value.get() == before + 1
    db.commit()
    assert _count(db, TenantModel) == 1
