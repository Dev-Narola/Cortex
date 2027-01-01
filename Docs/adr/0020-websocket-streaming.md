# ADR 0020: Chat over a WebSocket

- Status: accepted
- Date: 2026-07-24, corrected 2026-12-30

## Context

An answer needs several seconds. With a normal request the user would look at an empty page all that time. The model sends its answer in small pieces, so we can show them as they come.

There are two common ways:

- **Server-Sent Events (SSE)**: a normal HTTP answer that stays open. Simple, but only from server to browser.
- **WebSocket**: an open line in both directions.

## Decision

A WebSocket at `/ws/conversations/{conversation_id}`. The client sends:

```json
{"type": "message", "content": "What is our refund rule?"}
```

A question has at most 8,000 characters. The server answers with these frames:

| Frame | Meaning |
|---|---|
| `message_start` | The answer begins; holds its id |
| `token` | A piece of text |
| `citation` | One source: document, chunk, score and a part of the text. The first one belongs to `[1]` |
| `message_complete` | Finished |
| `error` | A code and a text, for example `RATE_LIMITED` or `GENERATION_FAILED` |

When the server closes the line, the number tells why:

| Code | Reason |
|---|---|
| 4400 | The message was not valid JSON, had the wrong form or was too long |
| 4401 | Not signed in |
| 4403 | Not allowed to use this conversation |
| 4429 | Too many requests |

Trying again does not help for these codes, so the web app does not reconnect by itself.

## Consequences

- **The token is in the address** (`?token=...`), because a browser cannot set headers on a WebSocket. Addresses often end up in logs. So nginx logs the path without the query, and the token lives only 30 minutes. Other clients should use the `Authorization` header.
- Every message checks the user, the rate limit and the monthly token limit again, because a line can stay open for a long time.
- If the line breaks, the part of the answer that was made is saved.
- **Looking back**, SSE would have been enough. The client never needs to send anything during an answer, and SSE works with normal headers. Changing it now would bring users nothing.
