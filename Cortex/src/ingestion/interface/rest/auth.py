"""Who may use the document routes: a JWT with a role or an API key with a scope."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from src.core.database import get_db
from src.core.dependencies import (
    _role_check,
    api_key_actor_user_id,
    get_current_user,
    require_api_key,
)
from src.identity.domain.entities import Role


@dataclass(frozen=True, slots=True)
class DocumentWriteAuth:
    """The caller of a document route, for reading as well as writing.

    ``created_by`` is the signed-in user or, for an API key, its issuer or the tenant
    owner. ``api_key_id`` is set only for an API key.
    """

    tenant_id: uuid.UUID
    created_by: uuid.UUID
    api_key_id: uuid.UUID | None = None

    @property
    def actor_user_id(self) -> uuid.UUID | None:
        """The user to name in the audit log. For an API key, the key is named."""
        return None if self.api_key_id else self.created_by


def require_document_read(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    db: Session = Depends(get_db),
) -> DocumentWriteAuth:
    """Needs the ``documents:read`` scope, or any role."""
    return _verify_ingestion_auth(
        required_scope="documents:read",
        min_role=Role.VIEWER,
        authorization=authorization,
        x_api_key=x_api_key,
        db=db,
    )


def require_document_write(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    db: Session = Depends(get_db),
) -> DocumentWriteAuth:
    """Needs the ``documents:write`` scope, or at least the MEMBER role."""
    return _verify_ingestion_auth(
        required_scope="documents:write",
        min_role=Role.MEMBER,
        authorization=authorization,
        x_api_key=x_api_key,
        db=db,
    )


def _api_key_auth(ctx, required_scope: str, db: Session) -> DocumentWriteAuth:
    if required_scope not in ctx.api_key.scopes:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"API Key missing required scope: {required_scope}",
        )
    created_by = api_key_actor_user_id(db, ctx)
    if created_by is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="API key has no attributable user (issuer and tenant owner missing).",
        )
    return DocumentWriteAuth(
        tenant_id=ctx.tenant.id, created_by=created_by, api_key_id=ctx.api_key.id
    )


def _verify_ingestion_auth(
    required_scope: str,
    min_role: Role,
    authorization: str | None,
    x_api_key: str | None,
    db: Session,
) -> DocumentWriteAuth:
    """Check the role of a JWT or the scope of an API key, and return the caller."""
    if x_api_key:
        ctx = require_api_key(x_api_key=x_api_key, authorization=None, db=db)
        return _api_key_auth(ctx, required_scope, db)

    if authorization:
        parts = authorization.split(None, 1)
        if len(parts) == 2 and parts[0].lower() == "bearer":
            token = parts[1].strip()
            # JWTs have 3 dot-separated parts; anything else is an API key.
            if len(token.split(".")) == 3:
                user, tenant = get_current_user(authorization=authorization, db=db)
                _role_check((user, tenant), min_role=min_role)
                return DocumentWriteAuth(tenant_id=tenant.id, created_by=user.id)
            ctx = require_api_key(x_api_key=None, authorization=authorization, db=db)
            return _api_key_auth(ctx, required_scope, db)

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required",
    )
