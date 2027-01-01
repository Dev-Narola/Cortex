"""Maps the identity entities to rows. The caller commits.

Users and API keys are read within one tenant. Only the two sign-in lookups,
``list_active_by_email`` and ``find_by_lookup``, go across tenants.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.identity.domain.entities import ApiKey, Plan, Role, Tenant, User
from src.identity.infrastructure.models import (
    ApiKeyModel,
    TenantModel,
    UserModel,
)
from src.shared.exceptions import ConflictException


def _as_utc(value: datetime) -> datetime:
    """SQLite, used in tests, drops the time zone; the domain requires one."""
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _tenant_to_model(tenant: Tenant) -> TenantModel:
    return TenantModel(
        id=tenant.id,
        name=tenant.name,
        slug=tenant.slug,
        plan=tenant.plan.value,
        settings=tenant.settings,
        is_active=tenant.is_active,
        created_at=tenant.created_at,
        updated_at=tenant.updated_at,
    )


def _model_to_tenant(model: TenantModel) -> Tenant:
    return Tenant.from_persistence(
        id=model.id,
        name=model.name,
        slug=model.slug,
        plan=Plan(model.plan),
        is_active=model.is_active,
        created_at=_as_utc(model.created_at),
        updated_at=_as_utc(model.updated_at),
        settings=dict(model.settings or {}),
    )


def _user_to_model(user: User) -> UserModel:
    return UserModel(
        id=user.id,
        tenant_id=user.tenant_id,
        email=user.email,
        password_hash=user.hashed_password,
        full_name=user.full_name,
        role=user.role.value,
        is_active=user.is_active,
        last_login=user.last_login,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


def _model_to_user(model: UserModel) -> User:
    return User(
        id=model.id,
        tenant_id=model.tenant_id,
        email=model.email,
        hashed_password=model.password_hash,
        full_name=model.full_name,
        role=Role(model.role),
        is_active=model.is_active,
        last_login=_as_utc(model.last_login) if model.last_login else None,
        created_at=_as_utc(model.created_at),
        updated_at=_as_utc(model.updated_at),
    )


def _api_key_to_model(key: ApiKey) -> ApiKeyModel:
    return ApiKeyModel(
        id=key.id,
        tenant_id=key.tenant_id,
        name=key.name,
        key_hash=key.key_hash,
        scopes=list(key.scopes),
        last_used_at=key.last_used_at,
        revoked_at=key.revoked_at,
        created_at=key.created_at,
        key_lookup=key.key_lookup,
        created_by=key.created_by,
        rate_limit_per_min=key.rate_limit_per_min,
    )


def _model_to_api_key(model: ApiKeyModel) -> ApiKey:
    return ApiKey(
        id=model.id,
        tenant_id=model.tenant_id,
        name=model.name,
        key_hash=model.key_hash,
        scopes=list(model.scopes or []),
        last_used_at=_as_utc(model.last_used_at) if model.last_used_at else None,
        revoked_at=_as_utc(model.revoked_at) if model.revoked_at else None,
        created_at=_as_utc(model.created_at),
        key_lookup=model.key_lookup,
        created_by=model.created_by,
        rate_limit_per_min=model.rate_limit_per_min,
    )


class TenantRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, tenant: Tenant) -> Tenant:
        model = _tenant_to_model(tenant)
        self._session.add(model)
        try:
            self._session.flush()
        except IntegrityError as exc:
            self._session.rollback()
            raise ConflictException(
                message=f"Tenant slug '{tenant.slug}' is already in use.",
                code=409,
                data={"field": "slug", "value": tenant.slug},
            ) from exc
        return _model_to_tenant(model)

    def update(self, tenant: Tenant) -> Tenant:
        model = self._session.get(TenantModel, tenant.id)
        if model is None:
            raise ConflictException(
                message=f"Tenant {tenant.id} does not exist.",
                code=409,
                data={"field": "id"},
            )
        model.name = tenant.name
        model.slug = tenant.slug
        model.plan = tenant.plan.value
        model.settings = tenant.settings
        model.is_active = tenant.is_active
        model.updated_at = tenant.updated_at
        try:
            self._session.flush()
        except IntegrityError as exc:
            self._session.rollback()
            raise ConflictException(
                message=f"Tenant slug '{tenant.slug}' is already in use.",
                code=409,
                data={"field": "slug", "value": tenant.slug},
            ) from exc
        return _model_to_tenant(model)

    def find_by_id(self, tenant_id: uuid.UUID) -> Tenant | None:
        model = self._session.get(TenantModel, tenant_id)
        return _model_to_tenant(model) if model else None

    def find_by_slug(self, slug: str) -> Tenant | None:
        stmt = select(TenantModel).where(TenantModel.slug == slug.lower())
        model = self._session.execute(stmt).scalar_one_or_none()
        return _model_to_tenant(model) if model else None

    def exists(self, *, tenant_id: uuid.UUID | None = None, slug: str | None = None) -> bool:
        if tenant_id is not None:
            return self._session.get(TenantModel, tenant_id) is not None
        if slug is not None:
            stmt = select(TenantModel.id).where(TenantModel.slug == slug.lower())
            return self._session.execute(stmt).scalar_one_or_none() is not None
        raise ValueError("TenantRepository.exists requires tenant_id or slug")

class UserRepository:
    """Every read takes a tenant, except ``list_active_by_email``."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, user: User) -> User:
        model = _user_to_model(user)
        self._session.add(model)
        try:
            self._session.flush()
        except IntegrityError as exc:
            self._session.rollback()
            raise ConflictException(
                message=(f"A user with email '{user.email}' already exists in this tenant."),
                code=409,
                data={"field": "email", "value": user.email},
            ) from exc
        return _model_to_user(model)

    def update(self, user: User) -> User:
        model = self._session.get(UserModel, user.id)
        if model is None:
            raise ConflictException(
                message=f"User {user.id} does not exist.",
                code=409,
                data={"field": "id"},
            )
        if model.tenant_id != user.tenant_id:
            raise ConflictException(
                message="User does not belong to the given tenant.",
                code=409,
                data={"field": "tenant_id"},
            )
        model.email = user.email
        model.password_hash = user.hashed_password
        model.full_name = user.full_name
        model.role = user.role.value
        model.is_active = user.is_active
        model.last_login = user.last_login
        model.updated_at = user.updated_at
        try:
            self._session.flush()
        except IntegrityError as exc:
            self._session.rollback()
            raise ConflictException(
                message=(f"A user with email '{user.email}' already exists in this tenant."),
                code=409,
                data={"field": "email", "value": user.email},
            ) from exc
        return _model_to_user(model)

    def save_last_login(self, user: User) -> None:
        """Write only that column: the password check takes long enough for a new
        password or role to be saved meanwhile, and ``update`` would undo it."""
        self._session.execute(
            update(UserModel).where(UserModel.id == user.id).values(last_login=user.last_login)
        )

    def find_by_id(self, user_id: uuid.UUID, *, tenant_id: uuid.UUID) -> User | None:
        model = self._session.get(UserModel, user_id)
        if model is None or model.tenant_id != tenant_id:
            return None
        return _model_to_user(model)

    def find_by_email(self, email: str, *, tenant_id: uuid.UUID) -> User | None:
        stmt = (
            select(UserModel)
            .where(UserModel.tenant_id == tenant_id)
            .where(UserModel.email == email.strip().lower())
        )
        model = self._session.execute(stmt).scalar_one_or_none()
        return _model_to_user(model) if model else None

    def list_active_by_email(self, email: str, *, limit: int) -> list[User]:
        """Across tenants, last used first: only for signing in without a workspace."""
        stmt = (
            select(UserModel)
            .join(TenantModel, TenantModel.id == UserModel.tenant_id)
            .where(UserModel.email == email.strip().lower())
            .where(UserModel.is_active.is_(True), TenantModel.is_active.is_(True))
            .order_by(func.coalesce(UserModel.last_login, UserModel.created_at).desc())
            .limit(limit)
        )
        return [_model_to_user(m) for m in self._session.execute(stmt).scalars().all()]

    def list_for_tenant(self, tenant_id: uuid.UUID) -> list[User]:
        stmt = (
            select(UserModel)
            .where(UserModel.tenant_id == tenant_id)
            .order_by(UserModel.created_at)
        )
        return [_model_to_user(m) for m in self._session.execute(stmt).scalars().all()]

    def lock_active_owners(self, tenant_id: uuid.UUID) -> int:
        """Count the owners and lock their rows until the commit: two owners who
        remove each other at the same moment must not both succeed."""
        stmt = (
            select(UserModel.id)
            .where(
                UserModel.tenant_id == tenant_id,
                UserModel.role == Role.OWNER.value,
                UserModel.is_active.is_(True),
            )
            .order_by(UserModel.id)
            .with_for_update()
        )
        return len(self._session.execute(stmt).scalars().all())

    def exists(
        self,
        *,
        tenant_id: uuid.UUID,
        email: str,
    ) -> bool:
        stmt = (
            select(UserModel.id)
            .where(UserModel.tenant_id == tenant_id)
            .where(UserModel.email == email.strip().lower())
        )
        return self._session.execute(stmt).scalar_one_or_none() is not None


class ApiKeyRepository:
    """Keys are listed within one tenant only: nobody may see all credentials."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, api_key: ApiKey) -> ApiKey:
        model = _api_key_to_model(api_key)
        self._session.add(model)
        self._session.flush()
        return _model_to_api_key(model)

    def find_by_lookup(self, key_lookup: str) -> ApiKey | None:
        """Find a key by the SHA-256 of its raw value. There is no tenant filter:
        the key itself says which tenant it belongs to."""
        model = self._session.execute(
            select(ApiKeyModel).where(ApiKeyModel.key_lookup == key_lookup)
        ).scalar_one_or_none()
        return _model_to_api_key(model) if model is not None else None

    def touch(self, api_key_id: uuid.UUID, when: datetime) -> None:
        """Write ``last_used_at`` without loading the row."""
        self._session.execute(
            update(ApiKeyModel).where(ApiKeyModel.id == api_key_id).values(last_used_at=when)
        )

    def list(
        self,
        tenant_id: uuid.UUID,
        *,
        include_revoked: bool = False,
        limit: int = 50,
        offset: int = 0,
    ) -> Sequence[ApiKey]:
        stmt = select(ApiKeyModel).where(ApiKeyModel.tenant_id == tenant_id)
        if not include_revoked:
            stmt = stmt.where(ApiKeyModel.revoked_at.is_(None))
        stmt = stmt.order_by(ApiKeyModel.created_at.desc()).limit(limit).offset(offset)
        return [_model_to_api_key(m) for m in self._session.execute(stmt).scalars().all()]

    def revoke(self, api_key_id: uuid.UUID, *, tenant_id: uuid.UUID) -> ApiKey | None:
        """A key that is already revoked keeps its first revocation time."""
        model = self._session.get(ApiKeyModel, api_key_id)
        if model is None or model.tenant_id != tenant_id:
            return None
        if model.revoked_at is None:
            from datetime import datetime

            model.revoked_at = datetime.now(UTC)
            self._session.flush()
        return _model_to_api_key(model)


__all__ = [
    "ApiKeyRepository",
    "TenantRepository",
    "UserRepository",
]
