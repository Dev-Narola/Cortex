"""HTTP routes for sign-in, users, tenants and API keys.

The request and response models live here, so the domain needs no framework.
"""

from __future__ import annotations

import uuid
from typing import Literal

import redis
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Path,
    Query,
    Request,
    Response,
    status,
)
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from src.core.config import settings as app_settings
from src.core.database import get_db
from src.core.dependencies import (
    get_current_user,
    require_admin,
    require_member,
)
from src.identity.application.services import (
    INVITE_TTL,
    MAX_WORKSPACES_TRIED,
    PASSWORD_RESET_TTL,
    AcceptInviteService,
    AuthenticateUserService,
    CreateApiKeyService,
    ManageUsersService,
    RegisterTenantService,
    ResetPasswordService,
    RevokeApiKeyService,
    UpdateProfileService,
    UpdateTenantService,
)
from src.identity.domain.entities import ApiKey, Plan, Role, Tenant, User
from src.identity.infrastructure import token_denylist
from src.identity.infrastructure.repositories import TenantRepository, UserRepository
from src.identity.infrastructure.security import MAX_PASSWORD_BYTES, decode_access_token
from src.limits.infrastructure.request_limits import enforce
from src.observability.application.audit_service import record_audit
from src.observability.domain.entities import AuditAction
from src.shared.exceptions import BaseAppException, ConflictException, UnauthorizedException

router = APIRouter()


def _client_ip(request: Request) -> str | None:
    """The caller's address: ``ProxyHeadersMiddleware`` has already applied
    ``X-Forwarded-For``, and only when a trusted proxy sent it."""
    return request.client.host if request.client else None


def _limit_signups(request: Request) -> None:
    """Public routes that hash a password: each call costs the CPU ~250 ms."""
    enforce("signup", str(_client_ip(request)), app_settings.LOGIN_ATTEMPTS_PER_MINUTE)


class _Base(BaseModel):
    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True)


class RegisterRequest(_Base):
    """Body for `POST /auth/register`. Unless both tenant fields are given, the
    user gets a "personal" workspace."""

    tenant_name: str | None = Field(default=None, min_length=1, max_length=255)
    tenant_slug: str | None = Field(default=None, min_length=2, max_length=63)
    email: str = Field(..., min_length=3, max_length=320)
    password: str = Field(..., min_length=8, max_length=MAX_PASSWORD_BYTES)
    full_name: str | None = Field(default=None, max_length=255)


class LoginRequest(_Base):
    """Body for `POST /auth/login`. `tenant_slug` is only needed when the same
    email and password open several workspaces (the 409 lists them)."""

    tenant_slug: str | None = Field(default=None, min_length=2, max_length=63)
    email: str = Field(..., min_length=3, max_length=320)
    password: str = Field(..., min_length=1, max_length=128)


class RefreshRequest(_Base):
    """Body for `POST /auth/refresh` and `POST /auth/logout`."""

    refresh_token: str = Field(..., min_length=10)


class UserResponse(_Base):
    id: uuid.UUID
    tenant_id: uuid.UUID
    email: str
    full_name: str | None = None
    role: Role
    is_active: bool
    last_login: str | None = None
    created_at: str


class TenantResponse(_Base):
    id: uuid.UUID
    name: str
    slug: str
    plan: Plan
    is_active: bool
    settings: dict
    created_at: str
    updated_at: str


class TokenResponse(_Base):
    access_token: str
    refresh_token: str
    token_type: str
    expires_in: int
    user: UserResponse
    tenant: TenantResponse


class UpdateProfileRequest(_Base):
    full_name: str | None = Field(default=None, max_length=255)


class UpdateTenantRequest(_Base):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    plan: Plan | None = None
    settings: dict | None = None


class CreateApiKeyRequest(_Base):
    name: str = Field(..., min_length=1, max_length=255)
    # Any other scope would give a key that can do nothing.
    scopes: list[Literal["documents:read", "documents:write"]] = Field(default_factory=list)
    # Per-key request limit; omitted = the tenant default.
    rate_limit_per_min: int | None = Field(default=None, ge=1, le=100_000)


class ApiKeyResponse(_Base):
    id: uuid.UUID
    tenant_id: uuid.UUID
    name: str
    scopes: list[str]
    rate_limit_per_min: int | None = None
    last_used_at: str | None = None
    revoked_at: str | None = None
    created_at: str


class ApiKeyCreatedResponse(ApiKeyResponse):
    """The only response that contains `raw_key`: it cannot be shown again."""

    raw_key: str


def _user_to_response(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        tenant_id=user.tenant_id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_active=user.is_active,
        last_login=user.last_login.isoformat() if user.last_login else None,
        created_at=user.created_at.isoformat(),
    )


def _tenant_to_response(tenant: Tenant) -> TenantResponse:
    return TenantResponse(
        id=tenant.id,
        name=tenant.name,
        slug=tenant.slug,
        plan=tenant.plan,
        is_active=tenant.is_active,
        settings=dict(tenant.settings or {}),
        created_at=tenant.created_at.isoformat(),
        updated_at=tenant.updated_at.isoformat(),
    )


def _api_key_to_response(key: ApiKey) -> ApiKeyResponse:
    return ApiKeyResponse(
        id=key.id,
        tenant_id=key.tenant_id,
        name=key.name,
        scopes=list(key.scopes),
        rate_limit_per_min=key.rate_limit_per_min,
        last_used_at=key.last_used_at.isoformat() if key.last_used_at else None,
        revoked_at=key.revoked_at.isoformat() if key.revoked_at else None,
        created_at=key.created_at.isoformat(),
    )


# Authentication


@router.post(
    "/auth/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new tenant with its owner user",
    responses={
        201: {"description": "Tenant created; tokens issued for the owner"},
        400: {"description": "Validation error"},
        409: {"description": "Tenant slug or owner email already in use"},
    },
)
def register_tenant(
    body: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Create a workspace and its first user, who becomes the owner and is signed
    in: the response contains an access and a refresh token."""
    _limit_signups(request)
    service = RegisterTenantService(db)
    result = service.execute(
        tenant_name=body.tenant_name,
        tenant_slug=body.tenant_slug,
        owner_email=body.email,
        owner_password=body.password,
        owner_full_name=body.full_name,
    )
    auth = AuthenticateUserService(db)
    issued = auth.execute(
        tenant_slug=result.tenant.slug,
        email=body.email,
        password=body.password,
    )
    record_audit(
        db,
        tenant_id=result.tenant.id,
        action=AuditAction.TENANT_CREATED,
        actor_user_id=issued.user.id,
        resource_type="tenant",
        resource_id=result.tenant.id,
        metadata={"slug": result.tenant.slug, "name": result.tenant.name},
        ip_address=_client_ip(request),
    )
    db.commit()
    response.status_code = status.HTTP_201_CREATED
    return TokenResponse(
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        token_type=issued.token_type,
        expires_in=issued.expires_in,
        user=_user_to_response(issued.user),
        tenant=_tenant_to_response(issued.tenant),
    )


@router.post(
    "/auth/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Authenticate and receive a fresh token pair",
    responses={
        200: {"description": "Authentication successful"},
        401: {"description": "Invalid credentials"},
        409: {"description": "Several workspaces match; `data.workspaces` lists them"},
    },
)
def login(
    body: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Sign in with email and password. `tenant_slug` chooses between several workspaces."""
    # Many addresses cannot share the work of guessing one password. The account's
    # limit is higher, so one address cannot use it up and lock the owner out.
    limit = app_settings.LOGIN_ATTEMPTS_PER_MINUTE
    enforce("login", str(_client_ip(request)), limit)
    enforce("login-account", body.email.lower(), limit * 5)
    slug = (body.tenant_slug or "").lower()
    try:
        issued = AuthenticateUserService(db).execute(
            tenant_slug=body.tenant_slug, email=body.email, password=body.password
        )
    except ConflictException:
        raise  # the password was right; a workspace has to be chosen
    except BaseAppException:
        if slug:
            tenant = TenantRepository(db).find_by_slug(slug)
            tenant_ids = [tenant.id] if tenant else []
        else:
            accounts = UserRepository(db).list_active_by_email(
                body.email, limit=MAX_WORKSPACES_TRIED
            )
            tenant_ids = [account.tenant_id for account in accounts]
        for tenant_id in tenant_ids:
            record_audit(
                db,
                tenant_id=tenant_id,
                action=AuditAction.LOGIN_FAILURE,
                resource_type="session",
                metadata={"tenant_slug": slug, "email": body.email},
                ip_address=_client_ip(request),
            )
        db.commit()
        raise
    record_audit(
        db,
        tenant_id=issued.tenant.id,
        action=AuditAction.LOGIN_SUCCESS,
        actor_user_id=issued.user.id,
        resource_type="session",
        resource_id=issued.user.id,
        ip_address=_client_ip(request),
    )
    db.commit()
    return TokenResponse(
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        token_type=issued.token_type,
        expires_in=issued.expires_in,
        user=_user_to_response(issued.user),
        tenant=_tenant_to_response(issued.tenant),
    )


@router.post(
    "/auth/refresh",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Exchange a refresh token for a new token pair",
    responses={
        200: {"description": "Token refreshed"},
        401: {"description": "Refresh token is invalid or expired"},
    },
)
def refresh_token(body: RefreshRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Trade a still-valid refresh token for a fresh access + refresh pair."""
    if token_denylist.is_revoked(body.refresh_token):
        raise UnauthorizedException(
            message="Refresh token has been revoked.", code=401, data={"field": "token"}
        )
    service = AuthenticateUserService(db)
    issued = service.refresh(refresh_token=body.refresh_token)
    return TokenResponse(
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        token_type=issued.token_type,
        expires_in=issued.expires_in,
        user=_user_to_response(issued.user),
        tenant=_tenant_to_response(issued.tenant),
    )


@router.post(
    "/auth/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke a refresh token (sign out)",
    responses={503: {"description": "Revocation store unavailable; token not revoked"}},
)
def logout(body: RefreshRequest) -> Response:
    """Sign out: the refresh token can no longer be exchanged. Access tokens
    stay valid until they expire (short-lived); the client discards them."""
    try:
        claims = decode_access_token(body.refresh_token, expected_type="refresh")
    except UnauthorizedException:
        return Response(status_code=status.HTTP_204_NO_CONTENT)  # already unusable
    try:
        token_denylist.revoke(body.refresh_token, expires_at=int(claims["exp"]))
    except redis.RedisError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": "Sign-out could not be recorded. Try again.", "code": 503},
        ) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# Users


@router.get(
    "/users/me",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Get the currently authenticated user",
    responses={
        200: {"description": "The current user"},
        401: {"description": "Not authenticated"},
    },
)
def get_me(
    current: tuple[User, Tenant] = Depends(get_current_user),
) -> UserResponse:
    user, _ = current
    return _user_to_response(user)


@router.patch(
    "/users/me",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Update the currently authenticated user's profile",
    responses={
        200: {"description": "Updated user"},
        401: {"description": "Not authenticated"},
        404: {"description": "User no longer exists"},
    },
)
def update_me(
    body: UpdateProfileRequest,
    current: tuple[User, Tenant] = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    user, _ = current
    service = UpdateProfileService(db)
    updated = service.execute(
        user_id=user.id,
        tenant_id=user.tenant_id,
        full_name=body.full_name,
    )
    return _user_to_response(updated)


# Tenants


@router.get(
    "/tenants/me",
    response_model=TenantResponse,
    status_code=status.HTTP_200_OK,
    summary="Get the current tenant",
    responses={
        200: {"description": "The current tenant"},
        401: {"description": "Not authenticated"},
    },
)
def get_my_tenant(
    current: tuple[User, Tenant] = Depends(get_current_user),
) -> TenantResponse:
    _, tenant = current
    return _tenant_to_response(tenant)


@router.patch(
    "/tenants/me",
    response_model=TenantResponse,
    status_code=status.HTTP_200_OK,
    summary="Update the current tenant (name, plan, or settings)",
    responses={
        200: {"description": "Updated tenant"},
        401: {"description": "Not authenticated"},
        403: {"description": "Caller is not owner/admin"},
        404: {"description": "Tenant no longer exists"},
    },
)
def update_my_tenant(
    body: UpdateTenantRequest,
    request: Request,
    current: tuple[User, Tenant] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> TenantResponse:
    user, tenant = current
    service = UpdateTenantService(db)
    updated = service.execute(
        tenant_id=tenant.id,
        name=body.name,
        plan=body.plan,
        settings=body.settings,
    )
    changed_fields: list[str] = []
    if body.name is not None and body.name != tenant.name:
        changed_fields.append("name")
    if body.plan is not None and body.plan != tenant.plan:
        changed_fields.append("plan")
    if body.settings is not None:
        changed_fields.append("settings")
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.TENANT_UPDATED,
        actor_user_id=user.id,
        resource_type="tenant",
        resource_id=tenant.id,
        metadata={"changed_fields": changed_fields},
        ip_address=_client_ip(request),
    )
    db.commit()
    return _tenant_to_response(updated)


# API keys


@router.post(
    "/api-keys",
    response_model=ApiKeyCreatedResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate a new API key (raw value shown once)",
    responses={
        201: {"description": "API key created; raw value returned exactly once"},
        400: {"description": "Validation error"},
        401: {"description": "Not authenticated"},
        403: {"description": "Caller is not owner/admin"},
    },
)
def create_api_key(
    body: CreateApiKeyRequest,
    request: Request,
    current: tuple[User, Tenant] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiKeyCreatedResponse:
    user, tenant = current
    service = CreateApiKeyService(db)
    issued = service.execute(
        tenant_id=tenant.id,
        name=body.name,
        scopes=list(body.scopes),
        created_by=user.id,
        rate_limit_per_min=body.rate_limit_per_min,
    )
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.API_KEY_CREATED,
        actor_user_id=user.id,
        resource_type="api_key",
        resource_id=issued.api_key.id,
        metadata={"name": body.name, "scopes": list(body.scopes)},
        ip_address=_client_ip(request),
    )
    db.commit()
    base = _api_key_to_response(issued.api_key)
    return ApiKeyCreatedResponse(
        **base.model_dump(),
        raw_key=issued.raw_key,
    )


@router.get(
    "/api-keys",
    response_model=list[ApiKeyResponse],
    status_code=status.HTTP_200_OK,
    summary="List the current tenant's API keys",
    responses={
        200: {"description": "List of API keys (hashes never exposed)"},
        401: {"description": "Not authenticated"},
    },
)
def list_api_keys(
    include_revoked: bool = Query(default=False),
    current: tuple[User, Tenant] = Depends(require_member),
    db: Session = Depends(get_db),
) -> list[ApiKeyResponse]:
    from src.identity.infrastructure.repositories import ApiKeyRepository

    _, tenant = current
    repo = ApiKeyRepository(db)
    keys = repo.list(tenant.id, include_revoked=include_revoked, limit=100, offset=0)
    return [_api_key_to_response(k) for k in keys]


@router.delete(
    "/api-keys/{api_key_id}",
    response_model=ApiKeyResponse,
    status_code=status.HTTP_200_OK,
    summary="Revoke an API key",
    responses={
        200: {"description": "API key revoked"},
        401: {"description": "Not authenticated"},
        403: {"description": "Caller is not owner/admin"},
        404: {"description": "API key not found"},
    },
)
def revoke_api_key(
    request: Request,
    api_key_id: uuid.UUID = Path(..., description="ID of the API key to revoke"),
    current: tuple[User, Tenant] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ApiKeyResponse:
    user, tenant = current
    service = RevokeApiKeyService(db)
    key = service.execute(api_key_id=api_key_id, tenant_id=tenant.id)
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.API_KEY_REVOKED,
        actor_user_id=user.id,
        resource_type="api_key",
        resource_id=key.id,
        metadata={"name": key.name},
        ip_address=_client_ip(request),
    )
    db.commit()
    return _api_key_to_response(key)


__all__ = ["router"]


# User management: list, invite, change role or activation, reset password


class InviteUserRequest(_Base):
    email: str = Field(..., min_length=3, max_length=320)
    role: Role = Role.MEMBER


class InviteResponse(_Base):
    email: str
    role: Role
    invite_token: str
    expires_in: int


class UpdateUserRequest(_Base):
    role: Role | None = None
    is_active: bool | None = None


class AcceptInviteRequest(_Base):
    token: str = Field(..., min_length=10)
    password: str = Field(..., min_length=8, max_length=MAX_PASSWORD_BYTES)
    full_name: str | None = Field(default=None, max_length=255)


class PasswordResetLinkResponse(_Base):
    reset_token: str
    expires_in: int


class ResetPasswordRequest(_Base):
    token: str = Field(..., min_length=10)
    password: str = Field(..., min_length=8, max_length=MAX_PASSWORD_BYTES)


@router.get("/users", response_model=list[UserResponse], summary="List the tenant's users")
def list_users(
    current: tuple[User, Tenant] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[UserResponse]:
    _, tenant = current
    return [_user_to_response(u) for u in ManageUsersService(db).list(tenant.id)]


@router.post(
    "/users/invite",
    response_model=InviteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Invite a user with a role (owner/admin only; token shown once)",
)
def invite_user(
    body: InviteUserRequest,
    request: Request,
    current: tuple[User, Tenant] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> InviteResponse:
    actor, tenant = current
    token = ManageUsersService(db).invite(actor=actor, email=body.email, role=body.role)
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.USER_INVITED,
        actor_user_id=actor.id,
        resource_type="user",
        metadata={"email": body.email.strip().lower(), "role": body.role.value},
        ip_address=_client_ip(request),
    )
    db.commit()
    return InviteResponse(
        email=body.email.strip().lower(),
        role=body.role,
        invite_token=token,
        expires_in=int(INVITE_TTL.total_seconds()),
    )


@router.post(
    "/users/{user_id}/password-reset",
    response_model=PasswordResetLinkResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Issue a one-time password reset token for a user (owner/admin only; shown once)",
)
def issue_password_reset(
    request: Request,
    user_id: uuid.UUID = Path(...),
    current: tuple[User, Tenant] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PasswordResetLinkResponse:
    actor, tenant = current
    token = ManageUsersService(db).password_reset_token(actor=actor, user_id=user_id)
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.USER_UPDATED,
        actor_user_id=actor.id,
        resource_type="user",
        resource_id=str(user_id),
        metadata={"event": "password_reset_issued"},
        ip_address=_client_ip(request),
    )
    db.commit()
    return PasswordResetLinkResponse(
        reset_token=token, expires_in=int(PASSWORD_RESET_TTL.total_seconds())
    )


@router.post(
    "/auth/reset-password",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Set a new password with a reset token",
)
def reset_password(
    body: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)
) -> Response:
    _limit_signups(request)
    user = ResetPasswordService(db).execute(token=body.token, password=body.password)
    record_audit(
        db,
        tenant_id=user.tenant_id,
        action=AuditAction.USER_UPDATED,
        actor_user_id=user.id,
        resource_type="user",
        resource_id=str(user.id),
        metadata={"event": "password_reset_completed"},
        ip_address=_client_ip(request),
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/users/{user_id}", response_model=UserResponse, summary="Change a user's role or activation")
def update_user(
    body: UpdateUserRequest,
    request: Request,
    user_id: uuid.UUID = Path(...),
    current: tuple[User, Tenant] = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    actor, tenant = current
    user = ManageUsersService(db).update(
        actor=actor, user_id=user_id, role=body.role, is_active=body.is_active
    )
    record_audit(
        db,
        tenant_id=tenant.id,
        action=AuditAction.ROLE_CHANGED if body.role is not None else AuditAction.USER_UPDATED,
        actor_user_id=actor.id,
        resource_type="user",
        resource_id=str(user_id),
        metadata={k: v for k, v in body.model_dump(mode="json").items() if v is not None},
        ip_address=_client_ip(request),
    )
    db.commit()
    return _user_to_response(user)


@router.post(
    "/auth/accept-invite",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Redeem an invite: create the account and sign in",
)
def accept_invite(
    body: AcceptInviteRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> TokenResponse:
    _limit_signups(request)
    issued = AcceptInviteService(db).execute(
        token=body.token, password=body.password, full_name=body.full_name
    )
    record_audit(
        db,
        tenant_id=issued.tenant.id,
        action=AuditAction.USER_UPDATED,
        actor_user_id=issued.user.id,
        resource_type="user",
        resource_id=str(issued.user.id),
        metadata={"event": "invite_accepted", "role": issued.user.role.value},
        ip_address=_client_ip(request),
    )
    db.commit()
    return TokenResponse(
        access_token=issued.access_token,
        refresh_token=issued.refresh_token,
        token_type=issued.token_type,
        expires_in=issued.expires_in,
        user=_user_to_response(issued.user),
        tenant=_tenant_to_response(issued.tenant),
    )
