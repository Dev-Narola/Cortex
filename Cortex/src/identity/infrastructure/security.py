"""Passwords (bcrypt), signed tokens (JWT) and API keys."""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import bcrypt
import jwt
from jwt import InvalidTokenError

from src.core.config import settings
from src.shared.exceptions import UnauthorizedException, ValidationException

# Part of the token contract: changing one signs everybody out.
JWT_ALGORITHM: str = "HS256"
JWT_ISSUER: str = "cortex"
JWT_AUDIENCE: str = "cortex-api"

# bcrypt reads no further than this and bcrypt>=5 raises on longer input.
MAX_PASSWORD_BYTES = 72


def jwt_default_expiry() -> timedelta:
    return timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)


# The prefix makes a leaked key easy to recognise.
_API_KEY_PREFIX: str = "ctx_"
_API_KEY_RAW_BYTES: int = 32  # 32 bytes -> 43 base64url chars after the prefix


def hash_password(plain_password: str) -> str:
    """Hash a password with bcrypt. A password over ``MAX_PASSWORD_BYTES`` is refused."""
    if not isinstance(plain_password, str) or not plain_password:
        raise ValidationException(
            message="Password must be a non-empty string.",
            code=400,
            data={"field": "password"},
        )
    if len(plain_password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise ValidationException(
            message=f"Password cannot be longer than {MAX_PASSWORD_BYTES} bytes.",
            code=400,
            data={"field": "password", "max_bytes": MAX_PASSWORD_BYTES},
        )
    salt = bcrypt.gensalt(rounds=settings.PASSWORD_BCRYPT_ROUNDS)
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Return whether the password matches. Raises only if an argument is empty."""
    if not isinstance(plain_password, str) or not plain_password:
        raise ValidationException(
            message="Password must be a non-empty string.",
            code=400,
            data={"field": "password"},
        )
    if not isinstance(hashed_password, str) or not hashed_password:
        raise ValidationException(
            message="Hashed password is required.",
            code=400,
            data={"field": "password"},
        )
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except ValueError:
        # Not a bcrypt hash, or a password over MAX_PASSWORD_BYTES.
        return False


def create_access_token(
    subject: str,
    *,
    extra_claims: dict[str, Any] | None = None,
    expires_delta: timedelta | None = None,
    token_type: str = "access",
) -> str:
    """Sign a JWT. ``token_type`` becomes the ``typ`` claim, which
    ``decode_access_token`` checks, so one kind of token cannot replace another."""
    if not subject:
        raise ValidationException(
            message="Token subject is required.",
            code=400,
            data={"field": "subject"},
        )
    now = datetime.now(UTC)
    expires_at = now + (expires_delta or jwt_default_expiry())
    payload: dict[str, Any] = {
        "sub": subject,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "typ": token_type,
    }
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=JWT_ALGORITHM)


def create_refresh_token(
    subject: str,
    *,
    extra_claims: dict[str, Any] | None = None,
) -> str:
    return create_access_token(
        subject,
        extra_claims=extra_claims,
        expires_delta=timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        token_type="refresh",
    )


def decode_access_token(
    token: str,
    *,
    expected_type: str = "access",
) -> dict[str, Any]:
    """Return the claims of a valid token.

    Raises ``UnauthorizedException`` if the signature, expiry, issuer, audience or
    type is wrong.
    """
    if not token or not isinstance(token, str):
        raise UnauthorizedException(
            message="Authorization token is missing.",
            code=401,
            data={"field": "token"},
        )
    try:
        claims = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[JWT_ALGORITHM],
            audience=JWT_AUDIENCE,
            issuer=JWT_ISSUER,
        )
    except InvalidTokenError as exc:
        raise UnauthorizedException(
            message=f"Invalid or expired token: {exc}",
            code=401,
            data={"field": "token"},
        ) from exc

    if claims.get("typ") != expected_type:
        raise UnauthorizedException(
            message=(
                f"Token of type '{claims.get('typ')}' cannot be used where "
                f"'{expected_type}' is required."
            ),
            code=401,
            data={"field": "token", "expected_type": expected_type},
        )
    return claims


def generate_api_key() -> str:
    """Return a new raw key. Show it once and never log it; only hashes are stored."""
    return _API_KEY_PREFIX + secrets.token_urlsafe(_API_KEY_RAW_BYTES)


def hash_api_key(raw_key: str) -> str:
    """For the ``key_hash`` column. Authentication uses ``api_key_lookup`` instead."""
    if not isinstance(raw_key, str) or not raw_key:
        raise ValidationException(
            message="API key must be a non-empty string.",
            code=400,
            data={"field": "api_key"},
        )
    salt = bcrypt.gensalt(rounds=10)
    return bcrypt.hashpw(raw_key.encode("utf-8"), salt).decode("utf-8")


def api_key_lookup(raw_key: str) -> str:
    """SHA-256 of a raw key, for the indexed lookup.

    A fast hash is safe here because a key is 256 random bits and cannot be
    guessed. Bcrypt is for passwords.
    """
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


__all__ = [
    "MAX_PASSWORD_BYTES",
    "JWT_ALGORITHM",
    "JWT_AUDIENCE",
    "JWT_ISSUER",
    "api_key_lookup",
    "create_access_token",
    "create_refresh_token",
    "decode_access_token",
    "generate_api_key",
    "hash_api_key",
    "hash_password",
    "verify_password",
]
