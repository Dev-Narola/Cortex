# ADR 0003: Tokens for people, keys for programs

- Status: accepted
- Date: 2026-07-22, corrected 2026-12-30

## Context

Two kinds of callers use the API. A person signs in with a password and works for some hours. A script runs for months without anybody to type a password. A long-lived secret in a browser is dangerous, and a short-lived one in a script is annoying.

## Decision

**People** get signed tokens (JWT, HS256): an access token for 30 minutes and a refresh token for 7 days. A refresh returns a new pair. The refresh token holds a short fingerprint of the password hash, so a new password ends every session.

**Programs** use API keys: `ctx_` and 32 random bytes, shown once. A key has scopes, `documents:read` and `documents:write`, can be revoked, and can have its own rate limit.

Passwords are hashed with `bcrypt`, called directly. (The first version of this text named the library `passlib`. It was never needed.)

## Why not the alternatives

- **Sessions in the database** can be ended at once, but every request needs a lookup. Cortex loads the user on every request anyway, so a deactivated user is still stopped at once.
- **Cookies** protect the token from scripts in the page. But the web app and the API are on different domains, so they need third-party cookies, which browsers block more and more.
- **A login service such as Auth0** would be less code, but one more company that must work.

## Consequences

- An access token cannot be taken back. After a logout it works until its 30 minutes are over.
- An old refresh token stays valid after a refresh, until it ends. Refusing it would sign people out when two tabs refresh at the same moment.
- The code has two ways to sign in, and both need tests. How a key is found quickly is in [ADR 0033](0033-api-key-lookup-and-request-limits.md).
