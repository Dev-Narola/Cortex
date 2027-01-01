"""Removes credentials and private text from log lines.

A safety net, not a licence: do not log a key, a prompt or a document's text.
"""

from __future__ import annotations

import re
from typing import Any

REDACTED = "[REDACTED]"

_KEYS = frozenset(
    {
        "password", "passwd", "pwd", "secret", "token", "api_key", "apikey", "authorization",
        "auth", "jwt", "bearer", "x-api-key", "private_key", "session", "cookie", "set-cookie",
        "prompt", "raw_prompt", "document_content", "raw_content",
    }
)  # fmt: skip
_KEY_SUFFIXES = ("_password", "_token", "_secret", "_key", "_apikey", "_jwt", "_authorization")

# Anywhere in a string: tokens end up inside URLs and error messages.
_CREDENTIALS = re.compile(
    r"eyJ[\w-]+\.[\w-]+\.[\w-]+"  # JWT
    r"|\bctx_[\w-]{20,}"  # Cortex API key
    r"|\b(?:sk|nvapi|xai)-[\w-]{20,}"  # OpenAI, Anthropic, NVIDIA, xAI
    r"|\bAKIA[A-Z0-9]{16}\b"  # AWS
    r"|(?<=://)[^\s/:@]+:[^\s/@]+(?=@)"  # user:password in a URL
)


def redact(value: Any) -> Any:
    """A copy of ``value`` without sensitive keys and credential-shaped text."""
    if isinstance(value, dict):
        return {
            key: REDACTED
            if str(key).lower() in _KEYS or str(key).lower().endswith(_KEY_SUFFIXES)
            else redact(item)
            for key, item in value.items()
        }
    if isinstance(value, list | tuple):
        items = [redact(item) for item in value]
        return tuple(items) if isinstance(value, tuple) else items
    if isinstance(value, str):
        return _CREDENTIALS.sub(REDACTED, value)
    return value


__all__ = ["REDACTED", "redact"]
