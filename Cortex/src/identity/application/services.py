"""Use cases of the identity context.

The services own the transaction: repositories flush, services commit.
"""

from __future__ import annotations

import hashlib
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import timedelta
from functools import lru_cache

from sqlalchemy.orm import Session

from src.identity.domain.entities import ApiKey, Plan, Role, Tenant, User
from src.identity.infrastructure.repositories import (
    ApiKeyRepository,
    TenantRepository,
    UserRepository,
)
from src.identity.infrastructure.security import (
    api_key_lookup,
    create_access_token,
    create_refresh_token,
    decode_access_token,
    generate_api_key,
    hash_api_key,
    hash_password,
    jwt_default_expiry,
    verify_password,
)
from src.shared.exceptions import (
    ConflictException,
    ForbiddenException,
    NotFoundException,
    UnauthorizedException,
    ValidationException,
)


@dataclass(frozen=True)
class RegisteredTenant:
    tenant: Tenant
    owner: User


@dataclass(frozen=True)
class IssuedToken:
    access_token: str
    refresh_token: str
    token_type: str
    expires_in: int
    user: User
    tenant: Tenant


@dataclass(frozen=True)
class IssuedApiKey:
    """The raw key exists only in this object: it cannot be read back later."""

    api_key: ApiKey
    raw_key: str


class RegisterTenantService:
    """Create a tenant and its owner in one transaction.

    A name or slug that is missing gets a "personal" default.
    """

    def __init__(self, session: Session) -> None:
        self._session = session
        self._tenants = TenantRepository(session)
        self._users = UserRepository(session)

    def execute(
        self,
        *,
        tenant_name: str | None,
        tenant_slug: str | None,
        owner_email: str,
        owner_password: str,
        owner_full_name: str | None = None,
    ) -> RegisteredTenant:
        if not owner_password or len(owner_password) < 8:
            raise ValidationException(
                message="Owner password must be at least 8 characters.",
                code=400,
                data={"field": "password", "min_length": 8},
            )

        derived_name, derived_slug = self._derive_tenant_identity(
            tenant_name=tenant_name,
            tenant_slug=tenant_slug,
            owner_email=owner_email,
        )

        # A chosen slug must be free; a generated one gets a suffix until it is.
        candidate_slug = derived_slug
        if tenant_slug is not None:
            if self._tenants.exists(slug=candidate_slug):
                raise ConflictException(
                    message=f"Tenant slug '{candidate_slug}' is already in use.",
                    code=409,
                    data={"field": "slug", "value": candidate_slug},
                )
        else:
            while self._tenants.exists(slug=candidate_slug):
                candidate_slug = f"{derived_slug}-{uuid.uuid4().hex[:6]}"

        tenant = Tenant.create(name=derived_name, slug=candidate_slug)
        tenant = self._tenants.create(tenant)

        owner = User.create(
            tenant_id=tenant.id,
            email=owner_email,
            hashed_password=hash_password(owner_password),
            role=Role.OWNER,
            full_name=owner_full_name,
        )
        owner = self._users.create(owner)

        self._session.commit()

        return RegisteredTenant(tenant=tenant, owner=owner)

    @staticmethod
    def _derive_tenant_identity(
        *,
        tenant_name: str | None,
        tenant_slug: str | None,
        owner_email: str,
    ) -> tuple[str, str]:
        """Return the given name and slug, with a "personal" default for what is missing."""
        local = owner_email.split("@", 1)[0]
        return (
            tenant_name or f"{local}'s workspace",
            tenant_slug.lower() if tenant_slug else f"personal-{uuid.uuid4().hex[:8]}",
        )


# shortcut: each workspace tried costs one bcrypt check, so only the five used last are
# tried; an older one has to be named in the request. Raise it if that becomes common.
MAX_WORKSPACES_TRIED = 5


class AuthenticateUserService:
    """Sign in with email and password, or with a refresh token."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._tenants = TenantRepository(session)
        self._users = UserRepository(session)

    def execute(
        self,
        *,
        email: str,
        password: str,
        tenant_slug: str | None = None,
    ) -> IssuedToken:
        """Without ``tenant_slug`` the password decides which workspace is meant.

        Raises ``ConflictException`` with the ``workspaces`` to choose from when
        the same email and password open more than one.
        """
        if tenant_slug:
            named = self._tenants.find_by_slug(tenant_slug)
            found = self._users.find_by_email(email, tenant_id=named.id) if named else None
            users = [found] if found else []
        else:
            users = self._users.list_active_by_email(email, limit=MAX_WORKSPACES_TRIED)
        if not users:
            # A fast "no" would reveal which workspaces and emails exist.
            verify_password(password, _dummy_hash())
        matches = [user for user in users if verify_password(password, user.hashed_password)]
        if not matches:
            raise UnauthorizedException(message="Invalid credentials.", code=401)
        tenants = [self._tenants.find_by_id(user.tenant_id) for user in matches]
        if len(matches) > 1:
            raise ConflictException(
                message="This account is in several workspaces. Choose one.",
                data={"workspaces": [{"slug": t.slug, "name": t.name} for t in tenants if t]},
            )
        user, tenant = matches[0], tenants[0]
        user.assert_can_login()
        if tenant is None or not tenant.is_active:
            raise ForbiddenException(message="This workspace is disabled.")

        user.record_login()
        self._users.save_last_login(user)
        self._session.commit()
        return _issue_tokens(user, tenant)

    def refresh(self, *, refresh_token: str) -> IssuedToken:
        """Exchange a valid refresh token for a new token pair."""
        claims = decode_access_token(refresh_token, expected_type="refresh")
        try:
            user_id = uuid.UUID(str(claims["sub"]))
            tenant_id = uuid.UUID(str(claims["tenant_id"]))
        except (KeyError, ValueError) as exc:
            raise UnauthorizedException(
                message="Refresh token is missing required claims.",
                code=401,
                data={"field": "token"},
            ) from exc

        user = self._users.find_by_id(user_id, tenant_id=tenant_id)
        tenant = self._tenants.find_by_id(tenant_id)
        if user is None or tenant is None or not tenant.is_active:
            raise UnauthorizedException(
                message="Refresh token references an unknown user or tenant.",
                code=401,
            )
        # A password change signs out every session that began before it.
        if claims.get("pwh") != _password_fingerprint(user.hashed_password):
            raise UnauthorizedException(message="Please sign in again.", code=401)
        user.assert_can_login()
        return _issue_tokens(user, tenant)


@lru_cache(maxsize=1)
def _dummy_hash() -> str:
    return hash_password(uuid.uuid4().hex)


def _issue_tokens(user: User, tenant: Tenant) -> IssuedToken:
    return IssuedToken(
        access_token=create_access_token(
            subject=str(user.id),
            extra_claims={
                "tenant_id": str(user.tenant_id),
                "role": user.role.value,
                "email": user.email,
            },
        ),
        refresh_token=create_refresh_token(
            subject=str(user.id),
            extra_claims={
                "tenant_id": str(user.tenant_id),
                "pwh": _password_fingerprint(user.hashed_password),
            },
        ),
        token_type="bearer",
        expires_in=int(jwt_default_expiry().total_seconds()),
        user=user,
        tenant=tenant,
    )


class UpdateProfileService:
    """Change a user's name. ``None`` leaves it as it is."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._users = UserRepository(session)

    def execute(
        self,
        *,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID,
        full_name: str | None = None,
    ) -> User:
        user = self._users.find_by_id(user_id, tenant_id=tenant_id)
        if user is None:
            raise NotFoundException(
                message="User not found.",
                code=404,
                data={"field": "id", "value": str(user_id)},
            )
        if full_name is not None:
            user.set_full_name(full_name)
        updated = self._users.update(user)
        self._session.commit()
        return updated


class CreateApiKeyService:
    """Create an API key. Only hashes of it are stored; the raw key is returned once."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._api_keys = ApiKeyRepository(session)

    def execute(
        self,
        *,
        tenant_id: uuid.UUID,
        name: str,
        scopes: Sequence[str] | None = None,
        created_by: uuid.UUID | None = None,
        rate_limit_per_min: int | None = None,
    ) -> IssuedApiKey:
        raw_key = generate_api_key()
        api_key = ApiKey.create(
            tenant_id=tenant_id,
            name=name,
            key_hash=hash_api_key(raw_key),
            scopes=list(scopes) if scopes else [],
            key_lookup=api_key_lookup(raw_key),
            created_by=created_by,
            rate_limit_per_min=rate_limit_per_min,
        )
        saved = self._api_keys.create(api_key)
        self._session.commit()
        return IssuedApiKey(api_key=saved, raw_key=raw_key)


class RevokeApiKeyService:
    """Revoke an API key. Revoking it again returns the same key, not an error."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._api_keys = ApiKeyRepository(session)

    def execute(
        self,
        *,
        api_key_id: uuid.UUID,
        tenant_id: uuid.UUID,
    ) -> ApiKey:
        key = self._api_keys.revoke(api_key_id, tenant_id=tenant_id)
        if key is None:
            raise NotFoundException(
                message="API key not found.",
                code=404,
                data={"field": "id", "value": str(api_key_id)},
            )
        self._session.commit()
        return key


class UpdateTenantService:
    """Update a tenant. ``None`` leaves a field as it is."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._tenants = TenantRepository(session)

    def execute(
        self,
        *,
        tenant_id: uuid.UUID,
        name: str | None = None,
        plan: Plan | str | None = None,
        settings: dict | None = None,
    ) -> Tenant:
        tenant = self._tenants.find_by_id(tenant_id)
        if tenant is None:
            raise NotFoundException(
                message="Tenant not found.",
                code=404,
                data={"field": "id", "value": str(tenant_id)},
            )
        if name is not None:
            tenant.rename(name)
        if plan is not None:
            tenant.change_plan(plan)
        if settings is not None:
            tenant.update_settings(settings)
        updated = self._tenants.update(tenant)
        self._session.commit()
        return updated


__all__ = [
    "AuthenticateUserService",
    "CreateApiKeyService",
    "IssuedApiKey",
    "IssuedToken",
    "RegisterTenantService",
    "RegisteredTenant",
    "RevokeApiKeyService",
    "UpdateProfileService",
    "UpdateTenantService",
]


INVITE_TTL = timedelta(hours=72)
PASSWORD_RESET_TTL = timedelta(hours=1)


def _password_fingerprint(hashed_password: str) -> str:
    # Embedded in reset and refresh tokens: they stop matching once the password
    # changes, so nothing has to be stored to revoke them.
    return hashlib.sha256(hashed_password.encode()).hexdigest()[:16]


class ManageUsersService:
    """What owners and admins may do with the users of their tenant.

    Only an owner may grant owner or admin, or change an owner. The last active
    owner cannot be demoted or deactivated. No mail is sent: an invite is a
    signed token that the caller passes on. It works once, because an email is
    unique within the tenant.
    """

    def __init__(self, session: Session) -> None:
        self._session = session
        self._users = UserRepository(session)

    def list(self, tenant_id: uuid.UUID) -> list[User]:
        return self._users.list_for_tenant(tenant_id)

    def invite(self, *, actor: User, email: str, role: Role) -> str:
        self._assert_may_grant(actor, role)
        email = email.strip().lower()
        if self._users.exists(tenant_id=actor.tenant_id, email=email):
            raise ConflictException(
                message="A user with this email already exists in this tenant.",
                code=409,
                data={"field": "email"},
            )
        return create_access_token(
            email,
            extra_claims={
                "tenant_id": str(actor.tenant_id),
                "role": role.value,
                "invited_by": str(actor.id),
            },
            expires_delta=INVITE_TTL,
            token_type="invite",
        )

    def update(
        self,
        *,
        actor: User,
        user_id: uuid.UUID,
        role: Role | None = None,
        is_active: bool | None = None,
    ) -> User:
        target = self._users.find_by_id(user_id, tenant_id=actor.tenant_id)
        if target is None:
            raise NotFoundException(message="User not found.", code=404, data={"user_id": str(user_id)})
        self._assert_may_manage(actor, target)
        if role is not None:
            self._assert_may_grant(actor, role)
        removes_owner = target.role == Role.OWNER and (
            (role is not None and role != Role.OWNER) or is_active is False
        )
        if removes_owner and self._users.lock_active_owners(actor.tenant_id) <= 1:
            raise ConflictException(message="The tenant's last owner can't be removed.", code=409)
        if role is not None:
            target.change_role(role)
        if is_active is True:
            target.activate()
        elif is_active is False:
            target.deactivate()
        saved = self._users.update(target)
        self._session.commit()
        return saved

    def password_reset_token(self, *, actor: User, user_id: uuid.UUID) -> str:
        """Return a one-hour token for the caller to pass on; no mail is sent.

        It works once: it stops matching as soon as the password changes.
        """
        target = self._users.find_by_id(user_id, tenant_id=actor.tenant_id)
        if target is None:
            raise NotFoundException(message="User not found.", code=404, data={"user_id": str(user_id)})
        self._assert_may_manage(actor, target)
        return create_access_token(
            str(target.id),
            extra_claims={
                "tenant_id": str(target.tenant_id),
                "pwh": _password_fingerprint(target.hashed_password),
            },
            expires_delta=PASSWORD_RESET_TTL,
            token_type="pwreset",
        )

    @staticmethod
    def _assert_may_manage(actor: User, target: User) -> None:
        """An admin manages members and viewers, and their own account."""
        if (
            target.role in (Role.OWNER, Role.ADMIN)
            and actor.role != Role.OWNER
            and actor.id != target.id
        ):
            raise ForbiddenException(message="Only an owner can manage owners and admins.", code=403)

    @staticmethod
    def _assert_may_grant(actor: User, role: Role) -> None:
        if role in (Role.OWNER, Role.ADMIN) and actor.role != Role.OWNER:
            raise ForbiddenException(
                message=f"Only an owner can grant the '{role.value}' role.", code=403
            )


class AcceptInviteService:
    """Redeem an invite token: create the user, then sign them in."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def execute(self, *, token: str, password: str, full_name: str | None = None) -> IssuedToken:
        claims = decode_access_token(token, expected_type="invite")
        try:
            tenant_id = uuid.UUID(str(claims["tenant_id"]))
            email, role = str(claims["sub"]), Role(claims["role"])
        except (KeyError, ValueError) as exc:
            raise UnauthorizedException(message="Malformed invite.", code=401) from exc
        tenant = TenantRepository(self._session).find_by_id(tenant_id)
        if tenant is None or not tenant.is_active:
            raise UnauthorizedException(message="Invite is no longer valid.", code=401)
        UserRepository(self._session).create(
            User.create(
                tenant_id=tenant.id,
                email=email,
                hashed_password=hash_password(password),
                role=role,
                full_name=full_name,
            )
        )  # 409 if the invite was already redeemed
        self._session.commit()
        return AuthenticateUserService(self._session).execute(
            tenant_slug=tenant.slug, email=email, password=password
        )


class ResetPasswordService:
    """Set a new password with a token that an owner or admin issued."""

    def __init__(self, session: Session) -> None:
        self._session = session
        self._users = UserRepository(session)

    def execute(self, *, token: str, password: str) -> User:
        claims = decode_access_token(token, expected_type="pwreset")
        invalid = UnauthorizedException(
            message="This reset link is invalid, expired, or already used.", code=401
        )
        try:
            user_id = uuid.UUID(str(claims["sub"]))
            tenant_id = uuid.UUID(str(claims["tenant_id"]))
        except (KeyError, ValueError) as exc:
            raise invalid from exc
        # Hash before loading the user: a role change during this slow step must stay.
        new_hash = hash_password(password)
        user = self._users.find_by_id(user_id, tenant_id=tenant_id)
        if (
            user is None
            or not user.is_active
            or claims.get("pwh") != _password_fingerprint(user.hashed_password)
        ):
            raise invalid
        user.set_password(new_hash)
        saved = self._users.update(user)
        self._session.commit()
        return saved
