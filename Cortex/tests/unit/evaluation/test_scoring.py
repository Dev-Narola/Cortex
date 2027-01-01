"""The arithmetic behind every published score, against cases worked out by hand."""

import pytest

from src.evaluation.scoring import (
    cited_sources,
    fixes_and_breaks,
    holds_evidence,
    mean,
    parse_verdict,
    score_retrieval,
    wilson,
)

ONE = [{"doc": "a.md", "evidence": "The limit is **10 MB** today."}]
TWO = [*ONE, {"doc": "b.md", "evidence": "It runs at 02:15 UTC."}]


def test_no_results_score_zero():
    assert score_retrieval(ONE, [], k=5) == {
        "doc_hit": 0.0, "passage_hit": 0.0, "doc_recall": 0.0, "mrr": 0.0,
    }


def test_the_right_document_is_not_yet_the_right_passage():
    hits = [("c.md", "Other."), ("a.md", "Another part."), ("a.md", "the limit is 10 MB today.")]
    assert score_retrieval(ONE, hits, k=2) == {
        "doc_hit": 1.0, "passage_hit": 0.0, "doc_recall": 1.0, "mrr": 0.5,
    }
    assert score_retrieval(ONE, hits, k=3)["passage_hit"] == 1.0


def test_one_of_two_passages_is_half_the_recall():
    hits = [("b.md", "## Backup\nIt runs at 02:15 UTC."), ("c.md", "The limit is 10 MB today.")]
    assert score_retrieval(TWO, hits, k=5) == {
        "doc_hit": 1.0, "passage_hit": 1.0, "doc_recall": 0.5, "mrr": 1.0,
    }


def test_nothing_can_prove_an_unanswerable_question():
    assert not holds_evidence([], "a.md", "The limit is 10 MB today.")


def test_a_quote_counts_only_in_its_own_document():
    assert holds_evidence(ONE, "a.md", "| THE limit is\n10 MB today. |")
    assert not holds_evidence(ONE, "b.md", "The limit is 10 MB today.")


def test_only_existing_sources_are_cited():
    assert cited_sources("Yes [1], also [Source 3] and [1], not [0] or [9].", count=3) == {1, 3}


@pytest.mark.parametrize(
    ("answer", "expected"),
    [("A 【1】.", {1}), ("A 【2†L3-L5】.", {2}), ("A [1, 2].", {1, 2}), ("A [10 MB] [x].", set())],
)
def test_every_citation_form_the_model_writes_counts(answer, expected):
    assert cited_sources(answer, count=20) == expected


def test_the_verdict_is_read_from_the_reply_or_refused():
    reply = (
        'Sure: {"refused": false, "correct": true, '
        '"claims": [{"claim": "a", "supported": true}, {"claim": "b", "supported": false}]}'
    )
    assert parse_verdict(reply) == {"refused": False, "correct": True, "claims": 2, "supported": 1}
    for bad in ("", "no json", '{"refused": "no", "correct": true, "claims": []}'):
        with pytest.raises(ValueError):
            parse_verdict(bad)


def test_an_empty_run_has_no_score():
    assert mean([]) is None
    assert wilson(0, 0) is None
    assert mean([1.0, 0.0, 0.0]) == 0.3333


def test_wilson_interval():
    # 8 of 10: centre (0.8 + 0.19208) / 1.38416, spread 0.31322 / 1.38416
    assert wilson(8, 10) == pytest.approx((0.4902, 0.9433), abs=1e-4)
    assert wilson(10, 10)[1] == 1.0


def test_fixes_and_breaks_compare_the_same_questions():
    baseline = {"q1": 0.0, "q2": 1.0, "q3": 1.0, "only here": 0.0}
    assert fixes_and_breaks(baseline, {"q1": 1.0, "q2": 0.0, "q3": 1.0}) == (1, 1)
