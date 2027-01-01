# ADR 0021: Old messages become a summary

- Status: accepted
- Date: 2026-07-24, corrected 2026-12-30

## Context

A model remembers nothing. Every call must send the whole conversation again. That costs more with each message, and at some point the text is too long for the model.

## Decision

The class `ContextWindowManager` in `Cortex/src/conversation/application/context_manager.py` gives the history a budget:

- `LLM_CONTEXT_WINDOW_TOKENS` (16,000) is the size of one prompt.
- `LLM_RESERVATION_TOKENS` (4,000) of it is kept for the rules, the sources and the answer.
- So **12,000 tokens** are for the history.

While the history fits, it is sent as it is. When it does not fit:

1. The newest messages stay word for word: as many as fit, at most 15.
2. All older ones are merged into a summary of at most 1,500 characters.
3. The summary is saved, with the time of the last message in it. The next question starts from there.

The next time, only the **new** old messages are merged into the existing summary. The whole conversation is never summarised again, so the cost does not grow with its length.

Tokens are guessed: 4 characters are one token. An exact count would need the tokenizer of each model.

## Why not the alternatives

- **Forget old messages**: simple, but the model then forgets what the user said at the beginning.
- **Search in old messages**: more exact, but it needs vectors for every message. Conversations here are not that long.

## Consequences

- A summary loses details, and a small mistake in it stays.
- If the summary call fails, the old summary is used and the messages in between are missing from that one prompt. The user still gets an answer.
- The guess of 4 characters is good for English and too low for languages such as Hindi or Chinese. The reservation gives some room for that.
- The user always sees all messages. The summary is only for the model.
