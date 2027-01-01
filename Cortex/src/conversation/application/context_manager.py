"""Fits the history of a conversation into the model's token budget.

If it does not fit, the oldest messages are merged into the existing summary. The
whole conversation is never summarised again, so the cost does not grow with it.
Tokens are estimated at 4 characters each, because the real count depends on the
model.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence

from src.conversation.domain.entities import Message, MessageRole
from src.conversation.domain.ports import LLMProvider, PromptMessage

logger = logging.getLogger(__name__)


# The prompts below ask for at most 1500 characters.
_SUMMARY_TOKENS = 1500 // 4


def _count_tokens(text: str | None) -> int:
    return max(1, len(text) // 4) if text else 0


class ContextWindowManager:
    """Chooses the summary and the messages that go into a prompt."""

    # Messages kept word for word when older ones are summarised.
    DEFAULT_RECENT_WINDOW: int = 15

    def __init__(
        self,
        *,
        llm_provider: LLMProvider,
        model_context_limit: int,
        reservation_tokens: int,
        recent_window: int | None = None,
    ) -> None:
        if model_context_limit <= 0:
            raise ValueError("model_context_limit must be > 0")
        if reservation_tokens < 0:
            raise ValueError("reservation_tokens must be >= 0")
        if reservation_tokens >= model_context_limit:
            raise ValueError(
                "reservation_tokens must be strictly less than model_context_limit"
            )
        self._llm = llm_provider
        self._limit = model_context_limit
        self._reservation = reservation_tokens
        self._recent_window = recent_window or self.DEFAULT_RECENT_WINDOW

    @property
    def history_budget(self) -> int:
        """Tokens for the summary and the messages together."""
        return self._limit - self._reservation

    async def get_usable_context(
        self,
        messages: Sequence[Message],
        summary: str | None,
    ) -> tuple[str | None, list[Message]]:
        """Return ``(summary, messages)``, the messages oldest first.

        If everything fits the budget, nothing changes. Otherwise the newest messages
        that fit stay and the older ones go into the summary. The newest message
        always stays, even if it alone is over the budget.
        """
        if not messages:
            return summary, []

        # Questions are stored without a token count, so theirs is estimated.
        sizes = [m.token_count or _count_tokens(m.content) for m in messages]
        if _count_tokens(summary) + sum(sizes) <= self.history_budget:
            return summary, list(messages)

        room = self.history_budget - _SUMMARY_TOKENS
        kept = 0
        for size in reversed(sizes[-self._recent_window :]):
            room -= size
            if kept and room < 0:
                break
            kept += 1
        keep = list(messages[len(messages) - kept :])
        to_compact = list(messages[: len(messages) - kept])

        new_summary = await self._summarize(
            existing_summary=summary,
            messages_to_compact=to_compact,
        )
        if new_summary is None:
            # There is no summary, so the older messages are missing from this prompt.
            return None, keep
        return new_summary, keep

    async def _summarize(
        self,
        *,
        existing_summary: str | None,
        messages_to_compact: list[Message],
    ) -> str | None:
        """Merge the messages into the summary. On an error, return the old summary."""
        if not messages_to_compact:
            return existing_summary

        joined = "\n".join(
            f"{m.role.value if isinstance(m.role, MessageRole) else m.role}: {m.content}"
            for m in messages_to_compact
        )
        if existing_summary:
            prompt = (
                "You are updating a running conversation summary.\n"
                "Merge the OLD SUMMARY and the NEW TURNS into a single, "
                "denser summary that preserves all key facts, decisions, "
                "and open questions. Do not introduce facts that are not "
                "present in either source. Stay under 1500 characters.\n\n"
                f"OLD SUMMARY:\n{existing_summary}\n\n"
                f"NEW TURNS:\n{joined}\n\n"
                "UPDATED SUMMARY:"
            )
        else:
            prompt = (
                "Summarize the following conversation turns into a dense "
                "summary that preserves key facts, decisions, and open "
                "questions. Do not introduce facts that are not present. "
                "Stay under 1500 characters.\n\n"
                f"TURNS:\n{joined}\n\n"
                "SUMMARY:"
            )

        try:
            new_summary = await self._llm.complete(
                messages=[PromptMessage("system", prompt)],
                temperature=0.0,
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning(
                "ContextWindowManager: summarisation failed (%s); "
                "keeping previous summary and trimming recent window "
                "to compensate.",
                exc,
            )
            return existing_summary

        cleaned = (new_summary or "").strip()
        return cleaned or existing_summary


__all__ = ["ContextWindowManager"]
