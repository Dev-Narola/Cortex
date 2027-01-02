# Product

What Cortex is for, who it is for, what it does today and what it leaves out.

## The problem

The knowledge of a team is spread over reports, notes and web pages. Normal search finds files that contain a word. People need an **answer**, and they need to check where it comes from, because they will act on it.

## What Cortex does

You upload documents. Then you ask questions in normal language and get an answer with links to the exact passages.

The rule behind the product: **an answer without a source is worth little.** So Cortex answers only from your documents, shows the passages it used, and says when it did not find an answer.

## Who it is for

- **A small team** that wants to ask questions about its own documents.
- **A developer** who wants to search those documents from a program, over REST or [MCP](mcp.md).

Each team has its own workspace. Nothing is shared between workspaces.

## Features

| Feature | State |
|---|---|
| Sign up, invite people, four roles | Works. No e-mail is sent; an admin copies the link |
| Upload PDF, DOCX, TXT and MD, or add a web page | Works. 10 MB at most, no scanned files |
| Search by meaning and by word, together | Works. Measured without the ranking step; see [evaluation.md](evaluation.md) |
| Chat with sources, word by word | Works |
| Knowledge graph with a 3D view | Works. Reads only the first part of a long document |
| Agents that search in several steps | Built and tested with a fake model. Not tried with a live model since the last big fix |
| MCP server with 8 tools | Works |
| API keys, limits, audit log, usage | Works. The cost is an estimate, and it is 0 for models without a known price |

## What Cortex does not do

- It does not train models. For chat it uses the API of a provider: NVIDIA or OpenAI. The model that finds passages by meaning is a small open one that runs on the server.
- It does not connect to Slack, Google Drive or mail. You upload files.
- It does not read scanned pages or pictures.
- It has no payments. Usage is counted, but nothing is charged, and the plan of a workspace changes no limit.
- It has no single sign-on.
- It is not built for thousands of users. It runs on one small server with a free model tier; see [Architecture.md](Architecture.md).

## Decisions about the product

**Say "I don't know".** A false answer costs more trust than a missing one. The model is told to say when the sources have no answer, and the evaluation contains questions that have none.

**Show passages, not only file names.** A reader checks a paragraph in seconds, but not a 40-page file.

**Private chats.** A chat belongs to one person. Admins cannot read it. The audit log shows that a chat was opened, renamed or deleted. It holds the title of the chat, but not the messages. The web app makes the title from the first question, so admins can see that one line.

**Free models first.** The default setup uses NVIDIA's free tier for chat and a model on our own server for search, so anybody can try Cortex at no cost. The price is a limit of about 40 requests a minute, and models that NVIDIA can retire at short notice. It has happened twice; see [ADR 0032](adr/0032-provider-recovery-halfvec-llm-reranker.md) and [ADR 0034](adr/0034-local-embedding-model.md).
