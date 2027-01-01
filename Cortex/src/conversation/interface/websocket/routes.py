"""``/ws/conversations/{conversation_id}``: the chat.

The JWT comes in the ``Authorization`` header or as ``?token=``, because a browser
cannot set headers on a WebSocket. Only the owner of the conversation may connect.
The messages are described in ``handlers.py``.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from contextlib import aclosing
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from src.conversation.application.services import AnswerQueryService
from src.conversation.domain.entities import Citation, Message, MessageRole
from src.conversation.infrastructure.repositories import (
    ConversationMessageRepository,
    ConversationRepository,
)
from src.conversation.interface.websocket.handlers import (
    make_citation,
    make_error,
    make_message_complete,
    make_message_start,
    make_token,
    parse_client_message,
)
from src.core.config import settings
from src.core.database import get_db
from src.core.dependencies import (
    _resolve_jwt_user,
    build_answer_query_service,
    get_async_db,
    load_active_user,
)
from src.limits.infrastructure.request_limits import enforce, enforce_token_budget
from src.shared.exceptions import UnauthorizedException

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ws/conversations", tags=["websocket"])

# 4000-4999 is free for applications. These mirror HTTP 401, 403, 400 and 429.
_CLOSE_UNAUTHORIZED = 4401
_CLOSE_FORBIDDEN = 4403
_CLOSE_BAD_REQUEST = 4400
_CLOSE_RATE_LIMITED = 4429

# gpt-oss models sometimes write 【1】 instead of [1].
_HAS_CITATION = re.compile(r"[\[【](?:source\s*)?\d", re.IGNORECASE)


async def _authenticate(
    websocket: WebSocket,
    db: Session,
) -> tuple[Any, Any] | None:
    """Return ``(user, tenant)``, or close the socket and return ``None``."""
    token: str | None = None
    auth = websocket.headers.get("Authorization")
    if auth and auth.lower().startswith("bearer "):
        token = auth.split(None, 1)[1].strip()
    if not token:
        token = websocket.query_params.get("token")

    if not token:
        await websocket.close(code=_CLOSE_UNAUTHORIZED)
        return None

    try:
        user_tenant: tuple[Any, Any] = await asyncio.to_thread(_resolve_jwt_user, token, db)
    except UnauthorizedException as exc:
        logger.info("WebSocket auth failed: %s", exc.message)
        await websocket.send_json(make_error("UNAUTHORIZED", exc.message))
        await websocket.close(code=_CLOSE_UNAUTHORIZED)
        return None
    except HTTPException as exc:
        await websocket.send_json(_rate_limited(exc))
        await websocket.close(code=_CLOSE_RATE_LIMITED)
        return None
    except Exception as exc:  # noqa: BLE001
        logger.exception("WebSocket auth unexpected error: %s", exc)
        await websocket.send_json(make_error("UNAUTHORIZED", "Authentication failed."))
        await websocket.close(code=_CLOSE_UNAUTHORIZED)
        return None

    return user_tenant


def _rate_limited(exc: HTTPException) -> dict:
    detail: dict[str, Any] = exc.detail if isinstance(exc.detail, dict) else {}
    return make_error("RATE_LIMITED", str(detail.get("message", exc.detail)))


def _check_turn(user_id: uuid.UUID, tenant_id: uuid.UUID, db: Session) -> None:
    """One socket can carry many questions: check the account and limits for each."""
    load_active_user(user_id, tenant_id, db)
    enforce("chat", str(user_id), settings.CHAT_MESSAGES_PER_MINUTE)
    enforce_token_budget(db, tenant_id)


@router.websocket("/{conversation_id}")
async def websocket_endpoint(
    websocket: WebSocket,
    conversation_id: uuid.UUID,
    db: AsyncSession = Depends(get_async_db),
    sync_db: Session = Depends(get_db),
) -> None:
    await websocket.accept()
    # The repositories are sync: they use ``sync_db`` in threads. Search is async.
    await _serve(websocket, conversation_id, db, sync_db)


async def _serve(
    websocket: WebSocket,
    conversation_id: uuid.UUID,
    db: AsyncSession,
    sync_db: Session,
) -> None:
    user_tenant = await _authenticate(websocket, sync_db)
    if user_tenant is None:
        return
    user, tenant = user_tenant

    conv_repo = ConversationRepository(sync_db)
    conversation = await asyncio.to_thread(
        conv_repo.get_by_id, conversation_id, tenant_id=tenant.id
    )
    if conversation is None or conversation.user_id != user.id:
        await websocket.send_json(
            make_error("FORBIDDEN", "Conversation not found in this tenant.")
        )
        await websocket.close(code=_CLOSE_FORBIDDEN)
        return

    # An idle tab must not hold a pooled connection.
    await asyncio.to_thread(sync_db.rollback)

    answer_service: AnswerQueryService = build_answer_query_service(db, sync_db)

    try:
        while True:
            raw_text = await websocket.receive_text()
            try:
                raw = json.loads(raw_text)
            except json.JSONDecodeError:
                await websocket.send_json(
                    make_error("BAD_REQUEST", "Invalid JSON.")
                )
                await websocket.close(code=_CLOSE_BAD_REQUEST)
                return

            try:
                _, payload = parse_client_message(raw)
            except ValueError as exc:
                await websocket.send_json(
                    make_error("BAD_REQUEST", str(exc))
                )
                await websocket.close(code=_CLOSE_BAD_REQUEST)
                return

            try:
                await asyncio.to_thread(_check_turn, user.id, tenant.id, sync_db)
            except UnauthorizedException as exc:
                await websocket.send_json(make_error("UNAUTHORIZED", exc.message))
                await websocket.close(code=_CLOSE_UNAUTHORIZED)
                return
            except HTTPException as exc:
                # The limit check read the database: give the connection back.
                await asyncio.to_thread(sync_db.rollback)
                await websocket.send_json(_rate_limited(exc))
                continue

            try:
                await _handle_one_turn(
                    websocket=websocket,
                    db=sync_db,
                    answer_service=answer_service,
                    conversation=conversation,
                    user_content=payload["content"],
                )
            finally:
                await db.rollback()
                await asyncio.to_thread(sync_db.rollback)
    except WebSocketDisconnect:
        logger.info(
            "WebSocket disconnected: tenant=%s conversation=%s",
            tenant.id,
            conversation_id,
        )
        return


async def _handle_one_turn(
    *,
    websocket: WebSocket,
    db: Session,
    answer_service: AnswerQueryService,
    conversation: Any,
    user_content: str,
) -> None:
    """Save the question, stream the answer, save it and send its citations.

    A failure sends an ``error`` frame. The socket stays open, so the user can ask
    again.
    """
    msg_repo = ConversationMessageRepository(db)
    user_message = Message.create(
        conversation_id=conversation.id,
        tenant_id=conversation.tenant_id,
        role=MessageRole.USER,
        content=user_content,
    )
    try:
        await asyncio.to_thread(_append_and_commit, db, msg_repo, user_message)
    except Exception as exc:  # noqa: BLE001
        logger.exception("Failed to persist user message: %s", exc)
        await websocket.send_json(
            make_error("PERSISTENCE_FAILED", "Could not save the user message.")
        )
        return

    assistant_id = uuid.uuid4()
    await websocket.send_json(make_message_start(assistant_id))

    collected_tokens: list[str] = []
    citations: list[Citation] = []
    failure: Exception | None = None

    try:
        # aclosing: after a lost connection the stream must record its usage before
        # the code below uses the same session in a thread.
        async with aclosing(
            answer_service.stream_answer(
                tenant_id=conversation.tenant_id,
                conversation_id=conversation.id,
                user_id=conversation.user_id,
                query=user_content,
            )
        ) as events:
            async for event in events:
                if event["kind"] == "token":
                    collected_tokens.append(event["content"])
                    await websocket.send_json(make_token(event["content"]))
                elif event["kind"] == "citation":
                    citations.append(event["citation"])  # sent once, after the tokens
        if not "".join(collected_tokens).strip():
            raise RuntimeError("the model returned an empty answer")
    except Exception as exc:  # noqa: BLE001 - reported below, after saving
        failure = exc

    # Save even a cut-off answer: the user may have read it before the
    # connection or the provider failed.
    full_content = "".join(collected_tokens)
    if not _HAS_CITATION.search(full_content):
        citations = []  # "not in the sources" must not show five source cards
    if full_content.strip():
        assistant_message = Message.create(
            id=assistant_id,
            conversation_id=conversation.id,
            tenant_id=conversation.tenant_id,
            role=MessageRole.ASSISTANT,
            content=full_content,
            token_count=_rough_token_count(full_content),
            retrieved_chunk_ids=[c.chunk_id for c in citations],
            model_name=answer_service.model_name,
        )
        try:
            await asyncio.to_thread(_append_and_commit, db, msg_repo, assistant_message)
        except Exception as exc:  # noqa: BLE001
            # shortcut: the answer was shown but is missing from history; add a
            # retry if this log line ever appears in production.
            logger.exception("Failed to persist assistant message: %s", exc)

    if isinstance(failure, WebSocketDisconnect):
        raise failure
    if failure is not None:
        # The exception text can name hosts, models or SQL: log it, don't send it.
        logger.error("Generation failed", exc_info=failure)
        await websocket.send_json(
            make_error(
                "GENERATION_FAILED",
                "Something went wrong while answering. Please try again in a moment.",
            )
        )
        return

    for citation in citations:
        await websocket.send_json(
            make_citation(
                document_id=citation.document_id,
                chunk_id=citation.chunk_id,
                document_title=citation.document_title,
                chunk_index=citation.chunk_index,
                score=citation.score,
                excerpt=citation.excerpt,
            )
        )
    await websocket.send_json(make_message_complete(assistant_id))


def _append_and_commit(db: Session, repo: ConversationMessageRepository, message: Message) -> None:
    try:
        repo.append(message)
        db.commit()
    except Exception:
        db.rollback()
        raise


def _rough_token_count(text: str) -> int:
    """About 4 characters per token: good enough for the history budget."""
    if not text:
        return 0
    return max(1, len(text) // 4)


__all__ = ["router"]
