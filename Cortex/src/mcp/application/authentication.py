"""Who is calling: an API key or a login token, resolved to a tenant and role."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy.orm import Session

from src.shared.exceptions import UnauthorizedException


@dataclass(frozen=True, slots=True)
class Caller:
    tenant_id: uuid.UUID
    user_id: uuid.UUID | None
    role: str
    api_key_id: uuid.UUID | None = None


def authenticate(db: Session, *, api_key: str | None, authorization: str | None) -> Caller:
    """Both ways count one request against the rate limits (429 when over)."""
    from src.core.dependencies import api_key_actor_user_id, get_current_user, require_api_key

    if not api_key:
        user, tenant = get_current_user(authorization=authorization, db=db)
        return Caller(tenant.id, user.id, user.role.value)

    ctx = require_api_key(x_api_key=api_key, authorization=None, db=db)
    # The role comes from the key's scopes, never from who created it, so a key
    # can't do more than it was granted.
    if "documents:read" not in ctx.api_key.scopes:
        raise UnauthorizedException(message="API key lacks the documents:read scope", code=401)
    role = "member" if "documents:write" in ctx.api_key.scopes else "viewer"
    return Caller(ctx.tenant.id, api_key_actor_user_id(db, ctx), role, ctx.api_key.id)


__all__ = ["Caller", "authenticate"]
