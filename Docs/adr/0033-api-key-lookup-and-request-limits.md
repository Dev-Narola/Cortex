# ADR 0033: Find API keys fast, limit requests

- Status: accepted
- Date: 2026-10-18, corrected 2026-12-30

## Context

API keys were stored only as bcrypt hashes. Bcrypt is slow on purpose, and its result is different each time, so the database cannot search for it. For each request the app compared the key with **every** key of **every** workspace, about 50 milliseconds each. A wrong key was the worst case. Anybody could stop the server with a few wrong keys, without an account.

There was also no limit on normal requests.

## Decision

**Finding a key.** The column `key_lookup` holds the SHA-256 of the key and has a unique index. One query finds it.

Is a fast hash safe here? For a password, no: people choose weak ones, and a fast hash lets an attacker try billions. An API key has 256 random bits, so there is nothing to guess.

**Rights.** A key has scopes and never the role of the person who made it. That person is saved, and documents that the key adds are stored under their name.

**Limits.** Redis counts requests in windows of one minute: for each workspace, for each key and for each login address. Agent runs are counted by the hour. Over the limit, the answer is `429` with `Retry-After`. `tenant_limits` and `rate_limit_per_min` can change the limit of one workspace or one key. The numbers are in [security.md](../security.md).

**When Redis is down, nothing is limited.** The other choice is to refuse everybody because a counter is broken.

## Consequences

- Windows are simple but not exact. Somebody can use the full limit at the end of one minute and again at the start of the next.
- Each request needs a short call to Redis.
- An API key made before this change does not work any more and must be made again.
- The limits are for all copies of the API together, because the counters are in Redis.
