"""
Unit tests for the ApiKey domain entity.
"""

from __future__ import annotations

import uuid

import pytest

from src.identity.domain.entities import ApiKey
from src.identity.infrastructure.security import hash_api_key
from src.shared.exceptions import ValidationException

SAMPLE_HASH = hash_api_key("ctx_test_raw_key_value")


def _tenant_id() -> uuid.UUID:
    return uuid.uuid4()


# ---------------------------------------------------------------------------
# Happy path
# ---------------------------------------------------------------------------


def test_create_api_key_with_minimal_fields():
    key = ApiKey.create(
        tenant_id=_tenant_id(),
        name="CI pipeline",
        key_hash=SAMPLE_HASH,
    )
    assert key.name == "CI pipeline"
    assert key.scopes == []
    assert key.revoked_at is None
    assert key.last_used_at is None
    assert isinstance(key.id, uuid.UUID)


def test_create_api_key_with_scopes():
    key = ApiKey.create(
        tenant_id=_tenant_id(),
        name="Staging",
        key_hash=SAMPLE_HASH,
        scopes=["documents:read", "search:read"],
    )
    assert key.scopes == ["documents:read", "search:read"]


def test_scopes_list_is_copied_not_aliased():
    scopes = ["a", "b"]
    key = ApiKey.create(
        tenant_id=_tenant_id(),
        name="k",
        key_hash=SAMPLE_HASH,
        scopes=scopes,
    )
    scopes.append("c")
    assert key.scopes == ["a", "b"]


# ---------------------------------------------------------------------------
# Business rules
# ---------------------------------------------------------------------------


def test_api_key_rejects_raw_key():
    """The entity must never accept a raw API key — only a hash."""
    with pytest.raises(ValidationException) as exc_info:
        ApiKey.create(
            tenant_id=_tenant_id(),
            name="Bad",
            key_hash="ctx_plaintext_value",
        )
    assert "bcrypt hash" in exc_info.value.message


def test_empty_name_rejected():
    with pytest.raises(ValidationException):
        ApiKey.create(
            tenant_id=_tenant_id(),
            name="",
            key_hash=SAMPLE_HASH,
        )


def test_whitespace_name_rejected():
    with pytest.raises(ValidationException):
        ApiKey.create(
            tenant_id=_tenant_id(),
            name="   ",
            key_hash=SAMPLE_HASH,
        )


def test_empty_hash_rejected():
    with pytest.raises(ValidationException):
        ApiKey.create(
            tenant_id=_tenant_id(),
            name="k",
            key_hash="",
        )


def test_scopes_must_be_list_of_strings():
    with pytest.raises(ValidationException):
        ApiKey.create(
            tenant_id=_tenant_id(),
            name="k",
            key_hash=SAMPLE_HASH,
            scopes=["a", 123],  # type: ignore[list-item]
        )


def test_scopes_cannot_have_empty_strings():
    with pytest.raises(ValidationException):
        ApiKey.create(
            tenant_id=_tenant_id(),
            name="k",
            key_hash=SAMPLE_HASH,
            scopes=["a", "  "],
        )


# ---------------------------------------------------------------------------
# Scopes
# ---------------------------------------------------------------------------


# ---------------------------------------------------------------------------
# Usage tracking
# ---------------------------------------------------------------------------


# ---------------------------------------------------------------------------
# Equality
# ---------------------------------------------------------------------------


def test_api_keys_equal_by_id():
    shared = uuid.uuid4()
    a = ApiKey(id=shared, tenant_id=_tenant_id(), name="x", key_hash=SAMPLE_HASH, scopes=[])
    b = ApiKey(id=shared, tenant_id=_tenant_id(), name="y", key_hash=SAMPLE_HASH, scopes=["*"])
    assert a == b
    assert hash(a) == hash(b)
