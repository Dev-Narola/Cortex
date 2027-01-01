"""The question set must fit the documents: a quote that is gone scores as a miss."""

from collections import Counter

import pytest

from scripts.run_evals import DOCS, chunk_file, corpus_files, load_questions
from src.evaluation.scoring import holds_evidence

ROWS = load_questions()


@pytest.fixture(scope="module")
def chunks() -> dict[str, list[str]]:
    """Every document as production cuts it."""
    return {
        path.relative_to(DOCS).as_posix(): [c["content"] for c in chunk_file(path)]
        for path in corpus_files()
    }


def test_the_set_is_large_enough_and_has_no_doubles():
    kinds = Counter(row["kind"] for row in ROWS)
    assert set(kinds) == {"exact", "paraphrase", "multi", "none"}
    assert len(ROWS) >= 90
    assert kinds["none"] >= 10
    assert len({row["id"] for row in ROWS}) == len(ROWS)
    assert len({row["question"].lower() for row in ROWS}) == len(ROWS)


@pytest.mark.parametrize("row", ROWS, ids=lambda row: row["id"])
def test_every_quote_stands_whole_in_one_chunk_of_its_document_only(row, chunks):
    assert set(row) == {"id", "kind", "question", "reference", "answers"}
    assert row["question"] and row["reference"]
    assert bool(row["answers"]) == (row["kind"] != "none")
    assert row["kind"] != "multi" or len(row["answers"]) == 2
    for answer in row["answers"]:
        assert answer["doc"] in chunks
        assert answer["evidence"] in (DOCS / answer["doc"]).read_text(encoding="utf-8")
        found_in = [
            doc
            for doc, texts in chunks.items()
            if any(holds_evidence([{**answer, "doc": doc}], doc, text) for text in texts)
        ]
        assert found_in == [answer["doc"]]
