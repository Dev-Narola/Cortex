"""FastAPI dependencies shared by all contexts: who is calling, with which role,
and the services that need more than one context.

A caller sends a JWT (``get_current_user``) or an API key (``require_api_key``).
Other contexts are imported inside the functions, because some of them import
this module.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import TYPE_CHECKING

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from src.core.config import settings
from src.core.database import SessionLocal, get_async_db, get_db  # noqa: F401 — re-exported
from src.shared.exceptions import (
    UnauthorizedException,
)

if TYPE_CHECKING:  # pragma: no cover - typing only
    from src.agents.application.executor import AgentExecutor
    from src.core.llm import LLMProvider
    from src.identity.domain.entities import ApiKey, Tenant


def _bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise UnauthorizedException(
            message="Missing Authorization header.",
            code=401,
            data={"field": "Authorization"},
        )
    parts = authorization.split(None, 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise UnauthorizedException(
            message="Authorization header must be of the form 'Bearer <token>'.",
            code=401,
            data={"field": "Authorization"},
        )
    return parts[1].strip()


@dataclass(frozen=True)
class ApiKeyContext:
    """The API key that was used, and its tenant."""

    tenant: Tenant
    api_key: ApiKey


def _resolve_jwt_user(token: str, db: Session):
    """Decode a JWT, then load the (user, tenant) it points at."""
    from src.identity.infrastructure.security import decode_access_token

    claims = decode_access_token(token, expected_type="access")
    try:
        user_id = uuid.UUID(str(claims["sub"]))
        tenant_id = uuid.UUID(str(claims["tenant_id"]))
    except (KeyError, ValueError) as exc:
        raise UnauthorizedException(
            message="Token is missing required claims.",
            code=401,
            data={"field": "token"},
        ) from exc

    return load_active_user(user_id, tenant_id, db)


def load_active_user(user_id: uuid.UUID, tenant_id: uuid.UUID, db: Session):
    """Load ``(user, tenant)``, refuse inactive ones, count one tenant request.

    Long-lived sockets call this per message: a token is only checked at connect.
    """
    from src.identity.infrastructure.repositories import TenantRepository, UserRepository

    user = UserRepository(db).find_by_id(user_id, tenant_id=tenant_id)
    tenant = TenantRepository(db).find_by_id(tenant_id)
    if user is None or tenant is None:
        raise UnauthorizedException(
            message="Authenticated user or tenant no longer exists.",
            code=401,
        )
    if not user.is_active or not tenant.is_active:
        raise UnauthorizedException(
            message="Account is inactive.",
            code=401,
        )
    from src.limits.infrastructure.request_limits import enforce_tenant

    enforce_tenant(db, tenant.id)
    return user, tenant


def get_current_user(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    """Resolve the current `(user, tenant)` from a JWT bearer token."""
    from src.identity.domain.entities import Tenant, User  # noqa: F401

    token = _bearer_token(authorization)
    return _resolve_jwt_user(token, db)


def get_current_tenant(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    """The current tenant, for routes that do not need the user."""
    _, tenant = get_current_user(authorization=authorization, db=db)
    return tenant


def _role_check(
    current,
    *,
    min_role,
):
    """Raise 403 unless the caller's role is at least ``min_role``."""
    user, tenant = current
    if not user.role.can_act_as(min_role):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "message": (f"This action requires at least the '{min_role.value}' role."),
                "code": 403,
                "data": {
                    "field": "role",
                    "required": min_role.value,
                    "actual": user.role.value,
                },
            },
        )
    return user, tenant


def require_admin(current=Depends(get_current_user)):
    """Allow OWNER or ADMIN."""
    from src.identity.domain.entities import Role

    return _role_check(current, min_role=Role.ADMIN)


def require_member(current=Depends(get_current_user)):
    """Allow OWNER, ADMIN or MEMBER, but not VIEWER."""
    from src.identity.domain.entities import Role

    return _role_check(current, min_role=Role.MEMBER)


def get_conversation_llm_provider():
    """A new client for the chat model that ``settings.LLM_PROVIDER`` names.

    Chat and reranking use it. Agents use ``get_llm_provider``.
    """
    provider = settings.LLM_PROVIDER.lower()
    if provider == "openai":
        from src.conversation.infrastructure.llm.openai import OpenAIProvider

        return OpenAIProvider(api_key=settings.OPENAI_API_KEY)
    if provider == "nvidia":
        from src.conversation.infrastructure.llm.nvidia import NVIDIAProvider

        return NVIDIAProvider()
    raise ValueError(
        f"unknown LLM_PROVIDER: {settings.LLM_PROVIDER!r}. "
        "Supported values: 'openai', 'nvidia'."
    )


def build_answer_query_service(async_db: AsyncSession, sync_db: Session):
    """Build the service that answers questions from documents.

    Search runs on the async session. History, summaries and usage events use the
    sync one, because their repositories are sync.
    """
    from src.conversation.application.services import AnswerQueryService
    from src.observability.application.billable import recorder_for_session
    from src.retrieval.dependencies import build_hybrid_search_service

    llm = get_conversation_llm_provider()
    billable = recorder_for_session(sync_db)
    search = build_hybrid_search_service(async_db, billable=billable)
    return AnswerQueryService(
        llm_provider=llm,
        search_service=search,
        db=sync_db,
        model_name=getattr(llm, "model", None),
        billable=billable,
    )


def require_api_key(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> ApiKeyContext:
    """Authenticate with an API key (``X-API-Key`` or ``Authorization: Bearer``).

    One indexed query finds the key by its SHA-256.
    """
    from datetime import UTC, datetime, timedelta

    from src.identity.infrastructure.repositories import ApiKeyRepository, TenantRepository
    from src.identity.infrastructure.security import api_key_lookup

    raw = x_api_key
    if not raw and authorization:
        parts = authorization.split(None, 1)
        if len(parts) == 2 and parts[0].lower() == "bearer":
            raw = parts[1].strip()
    if not raw:
        raise UnauthorizedException(
            message="API key is required (X-API-Key or Authorization: Bearer).",
            code=401,
            data={"field": "api_key"},
        )

    keys = ApiKeyRepository(db)
    key = keys.find_by_lookup(api_key_lookup(raw))
    tenant = TenantRepository(db).find_by_id(key.tenant_id) if key is not None else None
    if key is None or not key.is_valid() or tenant is None or not tenant.is_active:
        raise UnauthorizedException(
            message="Invalid API key.", code=401, data={"field": "api_key"}
        )
    from src.limits.infrastructure.request_limits import enforce_api_key

    enforce_api_key(db, key, tenant.id)
    now = datetime.now(UTC)
    # Throttle the last_used_at write: one UPDATE per key per minute, not per request.
    if key.last_used_at is None or now - key.last_used_at > timedelta(minutes=1):
        keys.touch(key.id, now)
        db.commit()
    return ApiKeyContext(tenant=tenant, api_key=key)


def api_key_actor_user_id(db: Session, ctx: ApiKeyContext) -> uuid.UUID | None:
    """The user to attribute an API-key action to: the issuer, or the tenant owner
    if the key has no issuer (for example, that user was deleted)."""
    if ctx.api_key.created_by is not None:
        return ctx.api_key.created_by
    from sqlalchemy import select

    from src.identity.infrastructure.models import UserModel

    return db.execute(
        select(UserModel.id)
        .where(UserModel.tenant_id == ctx.tenant.id, UserModel.role == "owner")
        .limit(1)
    ).scalar_one_or_none()


__all__ = [
    "ApiKeyContext",
    "get_agent_executor",
    "build_answer_query_service",
    "get_async_db",
    "get_current_tenant",
    "get_current_user",
    "get_db",
    "require_admin",
    "api_key_actor_user_id",
    "require_api_key",
    "require_member",
]


_llm_provider_singleton = None


def get_llm_provider() -> LLMProvider:
    """The tool-calling model client for agents and graph extraction, one per
    process. Chat streams through ``get_conversation_llm_provider`` instead."""
    global _llm_provider_singleton
    if _llm_provider_singleton is None:
        from src.core.llm import OpenAILLMProvider

        provider = settings.LLM_PROVIDER.lower()
        if provider == "openai":
            _llm_provider_singleton = OpenAILLMProvider()
        elif provider == "nvidia":
            _llm_provider_singleton = OpenAILLMProvider(
                api_key=settings.NVIDIA_API_KEY,
                base_url=settings.NVIDIA_BASE_URL,
                default_model=settings.NVIDIA_MODEL,
                reasoning_effort=settings.NVIDIA_REASONING_EFFORT,
            )
        else:
            raise ValueError(
                f"unknown LLM_PROVIDER: {settings.LLM_PROVIDER!r}. "
                "Supported values: 'openai', 'nvidia'."
            )
    return _llm_provider_singleton


def get_agent_executor(db: Session = Depends(get_db)) -> AgentExecutor:
    from functools import partial

    from src.agents.application.executor import AgentExecutor
    from src.graph_retrieval.application.services import GraphRetrievalService
    from src.observability.application.billable import recorder_for_session
    from src.retrieval.dependencies import search_documents

    return AgentExecutor(
        db,
        llm=get_llm_provider(),
        search=partial(search_documents, usage_db=db),
        billable=recorder_for_session(db),
        graph_retrieval=GraphRetrievalService(db),
    )
