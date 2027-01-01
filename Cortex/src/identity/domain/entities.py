"""Tenants, users, API keys and roles.

Plain Python: this module must not import FastAPI, SQLAlchemy or any other
infrastructure.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import Enum
from typing import ClassVar

from src.shared.exceptions import (
    UnauthorizedException,
    ValidationException,
)


class Plan(str, Enum):
    """Subscription plan of a tenant. It is stored, but no limit depends on it."""

    FREE = "free"
    PRO = "pro"
    ENTERPRISE = "enterprise"


class Role(str, Enum):
    """What a user may do in their tenant, from least to most privileged."""

    VIEWER = "viewer"
    MEMBER = "member"
    ADMIN = "admin"
    OWNER = "owner"

    def rank(self) -> int:
        return _ROLE_RANK[self]

    def can_act_as(self, other: Role) -> bool:
        """A user with this role may exercise a permission requiring `other`."""
        return self.rank() >= other.rank()


_ROLE_RANK: dict[Role, int] = {
    Role.VIEWER: 0,
    Role.MEMBER: 1,
    Role.ADMIN: 2,
    Role.OWNER: 3,
}


# Lowercase letters and digits, with single hyphens between them.
_SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


@dataclass(eq=False)
class Tenant:
    """The root of all tenant-scoped data.

    The slug is lowercase and URL-safe; the database keeps it unique. Every
    method that changes the tenant also updates ``updated_at``.
    """

    name: str
    slug: str
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    plan: Plan = Plan.FREE
    is_active: bool = True
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    settings: dict = field(default_factory=dict)

    _SLUG_MIN_LENGTH: ClassVar[int] = 2
    _SLUG_MAX_LENGTH: ClassVar[int] = 63
    _NAME_MAX_LENGTH: ClassVar[int] = 255

    @classmethod
    def create(
        cls,
        name: str,
        slug: str,
        *,
        plan: Plan | str = Plan.FREE,
        is_active: bool = True,
        settings: dict | None = None,
    ) -> Tenant:
        now = datetime.now(UTC)
        return cls(
            name=name,
            slug=slug,
            plan=plan,  # type: ignore[arg-type]
            is_active=is_active,
            created_at=now,
            updated_at=now,
            settings=settings or {},
        )

    @classmethod
    def from_persistence(
        cls,
        *,
        id: uuid.UUID,
        name: str,
        slug: str,
        plan: Plan,
        is_active: bool,
        created_at: datetime,
        updated_at: datetime,
        settings: dict,
    ) -> Tenant:
        """Rebuild a tenant from a stored row.

        Only the timestamps are checked: the rest was validated when it was written.
        """
        instance = object.__new__(cls)
        object.__setattr__(instance, "id", id)
        object.__setattr__(instance, "name", name)
        object.__setattr__(instance, "slug", slug)
        object.__setattr__(instance, "plan", plan if isinstance(plan, Plan) else Plan(plan))
        object.__setattr__(instance, "is_active", is_active)
        object.__setattr__(instance, "created_at", created_at)
        object.__setattr__(instance, "updated_at", updated_at)
        object.__setattr__(instance, "settings", dict(settings or {}))
        cls._validate_timestamps(instance.created_at, instance.updated_at)
        return instance

    def __post_init__(self) -> None:
        object.__setattr__(self, "name", self._validate_name(self.name))
        object.__setattr__(self, "slug", self._validate_slug(self.slug))
        object.__setattr__(self, "plan", self._validate_plan(self.plan))
        self._validate_timestamps(self.created_at, self.updated_at)
        if not isinstance(self.settings, dict):
            raise ValidationException(
                message="Tenant settings must be a dictionary.",
                code=400,
                data={"field": "settings"},
            )

    @staticmethod
    def _validate_name(name: str) -> str:
        if not isinstance(name, str):
            raise ValidationException(
                message="Tenant name must be a string.",
                code=400,
            )
        cleaned = name.strip()
        if not cleaned:
            raise ValidationException(
                message="Tenant name cannot be empty.",
                code=400,
                data={"field": "name"},
            )
        if len(cleaned) > Tenant._NAME_MAX_LENGTH:
            raise ValidationException(
                message=(f"Tenant name cannot exceed {Tenant._NAME_MAX_LENGTH} characters."),
                code=400,
                data={"field": "name", "max_length": Tenant._NAME_MAX_LENGTH},
            )
        return cleaned

    def _validate_slug(self, slug: str) -> str:
        if not isinstance(slug, str):
            raise ValidationException(
                message="Tenant slug must be a string.",
                code=400,
            )
        cleaned = slug.strip().lower()
        if not cleaned:
            raise ValidationException(
                message="Tenant slug cannot be empty.",
                code=400,
                data={"field": "slug"},
            )
        if len(cleaned) < self._SLUG_MIN_LENGTH or len(cleaned) > self._SLUG_MAX_LENGTH:
            raise ValidationException(
                message=(
                    f"Tenant slug must be between {self._SLUG_MIN_LENGTH} "
                    f"and {self._SLUG_MAX_LENGTH} characters."
                ),
                code=400,
                data={
                    "field": "slug",
                    "min_length": self._SLUG_MIN_LENGTH,
                    "max_length": self._SLUG_MAX_LENGTH,
                },
            )
        if not _SLUG_PATTERN.match(cleaned):
            raise ValidationException(
                message=(
                    "Tenant slug must be lowercase alphanumeric with optional "
                    "single hyphens (e.g. 'acme-corp')."
                ),
                code=400,
                data={"field": "slug"},
            )
        return cleaned

    @staticmethod
    def _validate_plan(plan: Plan | str) -> Plan:
        if isinstance(plan, Plan):
            return plan
        if isinstance(plan, str):
            try:
                return Plan(plan)
            except ValueError as exc:
                raise ValidationException(
                    message=(
                        f"Invalid plan '{plan}'. Must be one of: "
                        f"{', '.join(p.value for p in Plan)}."
                    ),
                    code=400,
                    data={"field": "plan", "value": plan},
                ) from exc
        raise ValidationException(
            message="Plan must be a Plan enum value or a valid plan string.",
            code=400,
            data={"field": "plan"},
        )

    @staticmethod
    def _validate_timestamps(created_at: datetime, updated_at: datetime) -> None:
        if created_at.tzinfo is None or updated_at.tzinfo is None:
            raise ValidationException(
                message="Timestamps must be timezone-aware.",
                code=400,
                data={"field": "created_at" if created_at.tzinfo is None else "updated_at"},
            )
        if updated_at < created_at:
            raise ValidationException(
                message="updated_at cannot be earlier than created_at.",
                code=400,
                data={"field": "updated_at"},
            )

    def _touch(self) -> None:
        object.__setattr__(self, "updated_at", datetime.now(UTC))

    def rename(self, new_name: str) -> None:
        object.__setattr__(self, "name", self._validate_name(new_name))
        self._touch()

    def change_plan(self, new_plan: Plan | str) -> None:
        plan_value = self._validate_plan(new_plan)
        object.__setattr__(self, "plan", plan_value)
        self._touch()

    def update_settings(self, new_settings: dict) -> None:
        """Replace the whole dict; nothing is merged."""
        if not isinstance(new_settings, dict):
            raise ValidationException(
                message="Tenant settings must be a dictionary.",
                code=400,
                data={"field": "settings"},
            )
        object.__setattr__(self, "settings", dict(new_settings))
        self._touch()

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, Tenant):
            return NotImplemented
        return self.id == other.id

    def __hash__(self) -> int:
        return hash(self.id)

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"Tenant(id={self.id!r}, name={self.name!r}, slug={self.slug!r}, "
            f"plan={self.plan!r}, is_active={self.is_active!r})"
        )


_EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@dataclass(eq=False)
class User:
    """A person who can sign in to one tenant.

    The email is lowercased. The database keeps it unique within the tenant, but
    the same email may exist in several tenants. Only a bcrypt hash of the
    password is accepted, never the password itself.
    """

    tenant_id: uuid.UUID
    email: str
    hashed_password: str
    role: Role
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    full_name: str | None = None
    is_active: bool = True
    last_login: datetime | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    _BCRYPT_PREFIXES: ClassVar[tuple[str, ...]] = ("$2a$", "$2b$", "$2y$")

    @classmethod
    def create(
        cls,
        tenant_id: uuid.UUID,
        email: str,
        hashed_password: str,
        role: Role | str,
        *,
        full_name: str | None = None,
        is_active: bool = True,
    ) -> User:
        now = datetime.now(UTC)
        return cls(
            tenant_id=tenant_id,
            email=email,
            hashed_password=hashed_password,
            role=role,  # type: ignore[arg-type]
            full_name=full_name,
            is_active=is_active,
            created_at=now,
            updated_at=now,
        )

    def __post_init__(self) -> None:
        self._validate_tenant_id(self.tenant_id)
        object.__setattr__(self, "email", self._validate_email(self.email))
        self._validate_hashed_password(self.hashed_password)
        object.__setattr__(self, "role", self._validate_role(self.role))
        self._validate_timestamps(self.created_at, self.updated_at)
        if self.last_login is not None and self.last_login.tzinfo is None:
            raise ValidationException(
                message="last_login must be timezone-aware.",
                code=400,
                data={"field": "last_login"},
            )

    @staticmethod
    def _validate_tenant_id(tenant_id: uuid.UUID) -> None:
        if not isinstance(tenant_id, uuid.UUID):
            raise ValidationException(
                message="User tenant_id must be a UUID.",
                code=400,
                data={"field": "tenant_id"},
            )

    @staticmethod
    def _validate_email(email: str) -> str:
        if not isinstance(email, str):
            raise ValidationException(
                message="User email must be a string.",
                code=400,
            )
        cleaned = email.strip().lower()
        if not cleaned:
            raise ValidationException(
                message="User email cannot be empty.",
                code=400,
                data={"field": "email"},
            )
        if len(cleaned) > 320:
            raise ValidationException(
                message="User email cannot exceed 320 characters.",
                code=400,
                data={"field": "email", "max_length": 320},
            )
        if not _EMAIL_PATTERN.match(cleaned):
            raise ValidationException(
                message="User email is not a valid email address.",
                code=400,
                data={"field": "email"},
            )
        return cleaned

    def _validate_hashed_password(self, hashed: str) -> None:
        if not isinstance(hashed, str) or not hashed:
            raise ValidationException(
                message="Hashed password is required.",
                code=400,
                data={"field": "password"},
            )
        if not any(hashed.startswith(p) for p in self._BCRYPT_PREFIXES):
            raise ValidationException(
                message=(
                    "Password must be provided as a bcrypt hash, never in "
                    "raw form. Use security.hash_password before creating "
                    "a User."
                ),
                code=400,
                data={"field": "password"},
            )
        if len(hashed) > 1024:
            raise ValidationException(
                message="Hashed password is unreasonably long.",
                code=400,
                data={"field": "password"},
            )

    @staticmethod
    def _validate_role(role: Role | str) -> Role:
        if isinstance(role, Role):
            return role
        if isinstance(role, str):
            try:
                return Role(role)
            except ValueError as exc:
                raise ValidationException(
                    message=(
                        f"Invalid role '{role}'. Must be one of: "
                        f"{', '.join(r.value for r in Role)}."
                    ),
                    code=400,
                    data={"field": "role", "value": role},
                ) from exc
        raise ValidationException(
            message="Role must be a Role enum value or a valid role string.",
            code=400,
            data={"field": "role"},
        )

    @staticmethod
    def _validate_timestamps(created_at: datetime, updated_at: datetime) -> None:
        if created_at.tzinfo is None or updated_at.tzinfo is None:
            raise ValidationException(
                message="Timestamps must be timezone-aware.",
                code=400,
                data={"field": "created_at" if created_at.tzinfo is None else "updated_at"},
            )

    def _touch(self) -> None:
        object.__setattr__(self, "updated_at", datetime.now(UTC))

    def set_full_name(self, new_name: str | None) -> None:
        if new_name is not None:
            new_name = new_name.strip() or None
        object.__setattr__(self, "full_name", new_name)
        self._touch()

    def set_password(self, hashed_password: str) -> None:
        self._validate_hashed_password(hashed_password)
        object.__setattr__(self, "hashed_password", hashed_password)
        self._touch()

    def change_role(self, new_role: Role | str) -> None:
        role_value = self._validate_role(new_role)
        object.__setattr__(self, "role", role_value)
        self._touch()

    def deactivate(self) -> None:
        if self.is_active:
            object.__setattr__(self, "is_active", False)
            self._touch()

    def activate(self) -> None:
        if not self.is_active:
            object.__setattr__(self, "is_active", True)
            self._touch()

    def record_login(self, when: datetime | None = None) -> None:
        when = when or datetime.now(UTC)
        if when.tzinfo is None:
            raise ValidationException(
                message="last_login must be timezone-aware.",
                code=400,
                data={"field": "last_login"},
            )
        object.__setattr__(self, "last_login", when)
        self._touch()

    def assert_can_login(self) -> None:
        if not self.is_active:
            raise UnauthorizedException(
                message="User account is inactive and cannot log in.",
                code=401,
                data={"field": "is_active"},
            )

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, User):
            return NotImplemented
        return self.id == other.id

    def __hash__(self) -> int:
        return hash(self.id)

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"User(id={self.id!r}, tenant_id={self.tenant_id!r}, "
            f"email={self.email!r}, role={self.role!r}, is_active={self.is_active!r})"
        )


@dataclass(eq=False)
class ApiKey:
    """A credential for programs, scoped to one tenant.

    The raw key is shown once, when it is created, and never stored: this class
    accepts only its bcrypt hash. A revoked key keeps its row but is never valid.
    """

    tenant_id: uuid.UUID
    name: str
    key_hash: str
    scopes: list[str]
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    last_used_at: datetime | None = None
    revoked_at: datetime | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    # SHA-256 of the raw key, for the indexed lookup. A fast hash is safe here
    # because the key is 256 random bits.
    key_lookup: str | None = None
    # User who issued the key; attributed as ``documents.created_by``.
    created_by: uuid.UUID | None = None
    # Per-key request limit; None = the tenant default.
    rate_limit_per_min: int | None = None

    @classmethod
    def create(
        cls,
        tenant_id: uuid.UUID,
        name: str,
        key_hash: str,
        scopes: list[str] | None = None,
        *,
        key_lookup: str | None = None,
        created_by: uuid.UUID | None = None,
        rate_limit_per_min: int | None = None,
    ) -> ApiKey:
        return cls(
            tenant_id=tenant_id,
            name=name,
            key_hash=key_hash,
            scopes=list(scopes) if scopes else [],
            key_lookup=key_lookup,
            created_by=created_by,
            rate_limit_per_min=rate_limit_per_min,
        )

    def __post_init__(self) -> None:
        self._validate_tenant_id(self.tenant_id)
        self._validate_name(self.name)
        self._validate_key_hash(self.key_hash)
        self._validate_scopes(self.scopes)
        if self.last_used_at is not None and self.last_used_at.tzinfo is None:
            raise ValidationException(
                message="last_used_at must be timezone-aware.",
                code=400,
                data={"field": "last_used_at"},
            )
        if self.revoked_at is not None and self.revoked_at.tzinfo is None:
            raise ValidationException(
                message="revoked_at must be timezone-aware.",
                code=400,
                data={"field": "revoked_at"},
            )

    @staticmethod
    def _validate_tenant_id(tenant_id: uuid.UUID) -> None:
        if not isinstance(tenant_id, uuid.UUID):
            raise ValidationException(
                message="ApiKey tenant_id must be a UUID.",
                code=400,
                data={"field": "tenant_id"},
            )

    @staticmethod
    def _validate_name(name: str) -> None:
        if not isinstance(name, str) or not name.strip():
            raise ValidationException(
                message="ApiKey name cannot be empty.",
                code=400,
                data={"field": "name"},
            )
        if len(name) > 255:
            raise ValidationException(
                message="ApiKey name cannot exceed 255 characters.",
                code=400,
                data={"field": "name", "max_length": 255},
            )

    def _validate_key_hash(self, key_hash: str) -> None:
        if not isinstance(key_hash, str) or not key_hash:
            raise ValidationException(
                message="ApiKey key_hash is required.",
                code=400,
                data={"field": "key_hash"},
            )
        if not any(key_hash.startswith(p) for p in User._BCRYPT_PREFIXES):
            raise ValidationException(
                message=(
                    "ApiKey key_hash must be a bcrypt hash. The raw key "
                    "value is never stored — hash it via "
                    "security.hash_api_key before constructing an ApiKey."
                ),
                code=400,
                data={"field": "key_hash"},
            )

    @staticmethod
    def _validate_scopes(scopes: list[str]) -> None:
        if not isinstance(scopes, list):
            raise ValidationException(
                message="ApiKey scopes must be a list of strings.",
                code=400,
                data={"field": "scopes"},
            )
        for scope in scopes:
            if not isinstance(scope, str) or not scope.strip():
                raise ValidationException(
                    message="Each ApiKey scope must be a non-empty string.",
                    code=400,
                    data={"field": "scopes"},
                )

    def is_valid(self) -> bool:
        return self.revoked_at is None

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, ApiKey):
            return NotImplemented
        return self.id == other.id

    def __hash__(self) -> int:
        return hash(self.id)

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"ApiKey(id={self.id!r}, tenant_id={self.tenant_id!r}, "
            f"name={self.name!r}, scopes={self.scopes!r}, "
            f"revoked={self.revoked_at is not None})"
        )


__all__ = ["ApiKey", "Plan", "Role", "Tenant", "User"]
