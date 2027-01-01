from src.ingestion.application.chunking import ChunkingConfig, chunk_text


def test_chunks_follow_headings_and_carry_their_path():
    text = """# Architecture
Overview.

## Ingestion Pipeline
This is about ingestion.

### Retry Handling
Retry is important.

## Search
Hybrid."""
    chunks = chunk_text(text, ChunkingConfig(chunk_size=50, overlap=0), {"parser": "markdown"})
    assert [c["metadata"]["heading_path"] for c in chunks] == [
        ["Architecture"],
        ["Architecture", "Ingestion Pipeline"],
        ["Architecture", "Ingestion Pipeline", "Retry Handling"],
        ["Architecture", "Search"],
    ]
    assert chunks[0]["metadata"]["parser"] == "markdown"


def test_a_title_without_text_joins_the_next_section():
    chunks = chunk_text("# Guide\n\n## Install\nRun it.", ChunkingConfig(), {})
    assert [c["content"] for c in chunks] == ["# Guide\n\n## Install\nRun it."]


def test_a_comment_in_a_code_block_is_not_a_heading():
    text = "# Setup\n```sh\n# install\nmake\n```\nDone."
    assert len(chunk_text(text, ChunkingConfig(), {})) == 1


def test_one_huge_line_is_split_and_nothing_is_lost():
    words = [f"word{i}" for i in range(3000)]
    chunks = chunk_text(" ".join(words), ChunkingConfig(chunk_size=200, overlap=20), {})
    assert all(c["token_count"] <= 200 for c in chunks)
    joined = " ".join(c["content"] for c in chunks)
    assert all(word in joined for word in words)


def test_a_full_chunk_overlaps_the_next_one():
    text = "\n".join(f"Sentence number {i} ends here." for i in range(60))
    chunks = chunk_text(text, ChunkingConfig(chunk_size=100, overlap=20), {})
    assert len(chunks) > 1
    for before, after in zip(chunks, chunks[1:], strict=False):
        assert after["content"].splitlines()[0] in before["content"]
        assert after["token_count"] <= 100


def test_empty_text_gives_no_chunks():
    assert chunk_text("  \n\n", ChunkingConfig(), {}) == []


def test_the_tokenizer_never_gets_a_huge_run_without_spaces(monkeypatch):
    """It needs four times as long for twice the length."""
    from src.ingestion.application import chunking

    sizes, real = [], chunking._tokens
    monkeypatch.setattr(chunking, "_tokens", lambda t: sizes.append(len(t)) or real(t))
    line = "ACGTTGCA" * 5000
    chunks = chunk_text(line, ChunkingConfig(chunk_size=200, overlap=0), {})
    assert "".join(c["content"] for c in chunks) == line
    assert max(sizes) <= 2000
