"""Splits a document into chunks along its headings and lines."""

import re
from dataclasses import dataclass
from functools import lru_cache

import tiktoken


@dataclass(frozen=True)
class ChunkingConfig:
    """Sizes in tokens. ``overlap`` repeats the end of a full chunk in the next
    one, so a passage cut in two is still found whole."""

    chunk_size: int = 1000
    overlap: int = 150


@lru_cache(maxsize=1)
def _encoder() -> tiktoken.Encoding:
    return tiktoken.get_encoding("cl100k_base")


def _tokens(text: str) -> list[int]:
    return _encoder().encode(text, disallowed_special=())


def _split_line(line: str, config: ChunkingConfig) -> list[str]:
    """Cut a line that alone is larger than a chunk (transcripts, minified text)."""
    # In pieces: the tokenizer needs quadratic time for a long run without spaces.
    tokens = [t for i in range(0, len(line), 2000) for t in _tokens(line[i : i + 2000])]
    if len(tokens) < config.chunk_size:
        return [line]
    size = config.chunk_size - 1  # room for the line break
    step = size - config.overlap
    return [
        _encoder().decode(tokens[start : start + size], errors="ignore")
        for start in range(0, max(1, len(tokens) - config.overlap), step)
    ]


def _tail(lines: list[tuple[str, int]], overlap: int) -> list[tuple[str, int]]:
    """The last whole lines that fit in ``overlap`` tokens."""
    kept: list[tuple[str, int]] = []
    for line, tokens in reversed(lines):
        overlap -= tokens
        if overlap < 0:
            break
        kept.insert(0, (line, tokens))
    return kept


def chunk_text(text: str, config: ChunkingConfig, metadata: dict) -> list[dict]:
    """``[{"content", "token_count", "metadata"}]``; ``metadata`` is copied into
    each chunk, plus its ``heading_path``."""
    chunks: list[dict] = []
    path: list[str] = []
    lines: list[tuple[str, int]] = []
    total = 0
    in_code = False

    def flush() -> None:
        content = "\n".join(line for line, _ in lines).strip()
        if content:
            chunks.append(
                {
                    "content": content,
                    "token_count": len(_tokens(content)),
                    "metadata": {**metadata, **({"heading_path": list(path)} if path else {})},
                }
            )

    for raw_line in text.split("\n"):
        if raw_line.lstrip().startswith("```"):
            in_code = not in_code
        heading = None if in_code else re.match(r"(#{1,6})\s+(.*)", raw_line)
        if heading:
            # A title directly above another heading joins the section below it:
            # on its own it would be a chunk that answers nothing.
            if any(line.strip() and not line.startswith("#") for line, _ in lines):
                flush()
                lines, total = [], 0
            level = len(heading.group(1))
            path = (path + [""] * level)[: level - 1] + [heading.group(2).strip()]
        for line in _split_line(raw_line, config):
            tokens = len(_tokens(line + "\n"))
            if lines and total + tokens > config.chunk_size:
                flush()
                lines = _tail(lines, min(config.overlap, config.chunk_size - tokens))
                total = sum(n for _, n in lines)
            lines.append((line, tokens))
            total += tokens
    flush()
    return chunks


__all__ = ["ChunkingConfig", "chunk_text"]
