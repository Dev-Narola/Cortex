# MCP

The **Model Context Protocol** (MCP) is a common language between AI programs and the systems they use. Without it, every AI client needs its own connector for Cortex. With it, any MCP client can search a workspace after you give it an address and a key.

## Connect a client

- Address: `https://<your-server>/api/v1/mcp`
- Header: `X-API-Key: ctx_...`

Make the key in the web app under Settings, API keys. It needs the scope `documents:read`. A login token in `Authorization: Bearer ...` works too, but it ends after 30 minutes.

Test it without a client:

```bash
curl https://<your-server>/api/v1/mcp \
  -H "X-API-Key: $CORTEX_KEY" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Tools

| Tool | What it does | Needs |
|---|---|---|
| `search_documents` | Searches the documents. `limit` 5, at most 20 | read |
| `ask_knowledge_base` | Answers one question with sources. It does not remember earlier questions | read |
| `list_documents` | Lists documents. `limit` 20, at most 100 | read |
| `get_document` | The text of one document, up to 50 chunks, at most 200 | read |
| `graph_search` | Entities and relationships by name | read |
| `get_agent_run` | The result of an agent run | read |
| `upload_document` | Saves a text as a new document, up to 1,000,000 characters | write |
| `run_agent` | Runs an agent and waits for the answer | write |

**Resources**: `cortex://tenant/settings`, `cortex://knowledge/document/{id}` and `cortex://graph/entity/{id}`.
**Prompts**: `summarize_document` and `explain_topic`.

## Rights

The rights come from the key, never from the person who made it. A key with only `documents:read` acts as a viewer. A key with `documents:write` as well acts as a member. A tool that the caller may not use looks the same as a tool that does not exist. With a login token, the role of the user counts.

Every call counts against the rate limits of the key and of the workspace, and is limited to one workspace.

## How it is built

- Transport: Streamable HTTP. One JSON-RPC 2.0 message in, one JSON answer out.
- **No sessions.** The server remembers nothing between two calls, so a restart breaks no client. The price: the server cannot send a message by itself.
- Protocol versions: `2025-06-18`, `2025-03-26` and `2024-11-05`.
- Methods: `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/templates/list`, `resources/read`, `prompts/list` and `prompts/get`.
- A message without an `id` is a notification and gets the status `202` with no body.

The tools call the same services as the REST API, so search and access rules exist once. The code is in `Cortex/src/mcp/application`: `authentication.py`, `message_router.py`, `tools.py`, `resources.py` and `prompts.py`.

When a tool fails, the answer has `isError: true` and a readable text, so the AI client can react. JSON-RPC errors are used only for wrong requests.
