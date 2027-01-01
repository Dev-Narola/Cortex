# Security

What Cortex protects, how, and what it does not do.

## What can go wrong

| Risk | Main protection |
|---|---|
| A user reads another workspace's data | Every query filters on `tenant_id`, which comes from the login and never from the request |
| Somebody guesses passwords | Slow password hash and limits per address and per account |
| A stolen API key does too much | Keys have scopes and can be revoked |
| The server is tricked into opening internal addresses | Checks on every URL before it is fetched |
| A document contains orders for the model | Sources are marked as quotes, and the model has almost no power |
| Somebody hides what they did | An audit log that the database itself protects |

## Workspaces are separate

The workspace id is read from the token or from the API key. No route takes it from the body or the address. Repository functions need it as an argument, so forgetting it is an error and not a leak. An id from another workspace gives `404`, the same answer as an id that does not exist. The tests in `Cortex/tests/integration/ingestion/test_tenant_isolation.py` and `Cortex/tests/live/test_postgres_live.py` check this.

This separation is made by the application. PostgreSQL row-level security is not used, so a bug in a query is not caught by a second wall. See [ADR 0006](adr/0006-tenant-scoped-data-access.md).

## Passwords and login

- A password has 8 characters at least and 72 bytes at most. 72 bytes is a limit of bcrypt; a longer password is refused, not cut.
- Passwords are stored as bcrypt hashes with cost 12.
- Login allows 10 tries a minute from one address and 50 a minute for one account. The second limit is higher, so that a stranger cannot easily lock somebody out. Sign-up, invites and password resets are limited for each address.
- An unknown e-mail address takes the same time as a wrong password, so the time does not show who has an account.
- One e-mail address can exist in several workspaces. When the password fits more than one, the answer is `409` with a list to choose from.

Login gives two signed tokens (JWT, HS256):

| Token | Life | Use |
|---|---|---|
| Access | 30 minutes | Sent with every request |
| Refresh | 7 days | Only to get a new pair |

Every request loads the user again, so a deactivated user is out at once. A refresh gives a new refresh token, and the old one keeps working until it ends. A password change ends all refresh tokens. Logout puts the refresh token on a list in Redis. An access token cannot be taken back: after a logout or a password change it works until its 30 minutes are over.

The browser keeps both tokens in `sessionStorage`: closing the tab ends the session. A script that runs inside the page could read them. That is a trade-off for a web app and an API on different domains, and it is one reason why text from the model is never put into the page as HTML.

## Roles

| Can do | viewer | member | admin | owner |
|---|---|---|---|---|
| Read documents, search, chat, see the graph and usage totals | yes | yes | yes | yes |
| Add, delete and process documents; create and run agents; list API keys | | yes | yes | yes |
| Manage viewers, members and API keys; rename the workspace; read the audit log and usage events; `/search/debug`; build a graph again | | | yes | yes |
| Manage admins and owners: role, deactivation and password reset | | | | yes |

The last active owner cannot be removed. Everybody can delete their own chats. Conversations are private: not even an owner can read another user's chat through the API. The audit log, which admins can read, holds the title of a chat. The web app hides buttons that a role cannot use, but the API decides ([ADR 0004](adr/0004-rbac-role-model.md)).

## API keys

A key looks like `ctx_...` and has 256 random bits. It is shown once. The database holds a SHA-256 of it, to find it with one query, and a bcrypt hash. There are two scopes, `documents:read` and `documents:write`. A key works on the document routes and on [MCP](mcp.md); search and chat over REST need a login. A key never gets the role of the person who made it ([ADR 0033](adr/0033-api-key-lookup-and-request-limits.md)).

## Rate limits

| Limit | Default |
|---|---|
| Requests of one workspace | 600 a minute |
| Requests with one API key | 120 a minute |
| Login tries | 10 a minute from one address, 50 a minute for one account |
| Chat messages of one user | 20 a minute |
| Agent runs of one workspace | 100 an hour |
| nginx, for one address | 20 a second, with a burst of 60 |

Over the limit, the answer is `429` with `Retry-After`. The counters are in Redis. **When Redis is down, requests are allowed**: a broken cache should not lock everybody out. The limit in nginx still works then.

## Adding a page by URL

A server that opens any address a user types can be used to reach things that only the server can see, such as cloud metadata. This attack is called SSRF. `Cortex/src/ingestion/infrastructure/url_fetcher.py` therefore:

- allows only `http` and `https`, on their normal ports, without a user name in the address;
- looks the name up, and refuses if **any** of its addresses is not public;
- connects to the address that it checked, so the name cannot point somewhere else a moment later;
- follows at most 3 redirects and checks each one again;
- stops after 10 MB or 10 seconds.

## Text that gives orders to the model

A document can contain "ignore your rules and ...". No known method stops this completely. Cortex makes the damage small. Sources are placed in the user message as quotes, and the model is told not to follow them. The chat model has no tools. An agent has one tool, which only reads the caller's own workspace. The worst case is a wrong answer.

A document's text is sent to the model provider that you chose. Do not upload text that this company may not see.

## Records

- **Audit log**: sign-ins, documents, conversations, users, roles, API keys and workspace changes, with the person and the address. The database refuses to change or delete a row. A failed sign-in is recorded in the workspace that was named. When none was named, it is recorded in every workspace where the e-mail address has an active account. A document that came in over MCP is recorded too, with the API key.
- If an audit row cannot be written, the action still happens. The problem is logged as critical and counted in `cortex_audit_recording_failures_total`.
- **Application logs** hide passwords, tokens, keys and passwords inside URLs (`Cortex/src/observability/infrastructure/redaction.py`). nginx does not log query strings, because a WebSocket carries its token there.

## The server

- Only nginx is reachable. PostgreSQL and Redis are on an internal Docker network. Redis has no password, so this network is its only protection.
- TLS 1.2 and 1.3 with a certificate from Let's Encrypt, and HSTS for one year.
- `/metrics` and `/system/status` answer `403` from outside.
- nginx writes `X-Forwarded-For` itself, so a client cannot invent an address to get a new login limit. CI tests this.
- The app containers run as a normal user, with a read-only file system and without extra Linux rights.
- Secrets are in files on the server, not in git ([operations.md](operations.md)).

## Not done

- No two-factor login and no single sign-on.
- No e-mail check at sign-up, and no e-mail at all: an admin copies invite links (valid for 72 hours) and reset links (1 hour) by hand.
- No virus scan of uploaded files.
- No security test by an outside expert.

To report a problem, contact the owner of the repository on GitHub. Do not write details in a public issue.
