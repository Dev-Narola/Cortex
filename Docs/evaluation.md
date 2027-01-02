# Evaluation

Normal tests say if the code works. They cannot say if search finds the right passage, or if an answer is true. This page explains how Cortex measures that.

## State today

**Search has a first score, without the ranking step.** It is from the CI run of 2027-01-02, with 85 questions and our own embedding model ([ADR 0034](adr/0034-local-embedding-model.md)):

| Way of searching | Right document in the first 5 | Right passage in the first 5 |
|---|---|---|
| `keyword` | 69 % | 65 % |
| `vector` | 76 % | 65 % |
| `hybrid` (both) | 80 % | 66 % |

With 85 questions, chance alone moves a score by about 10 points. So `hybrid` looks better at finding the document, and the passage scores are the same.

**The full run has not been done**: search with ranking, and the answers. It needs a model key. CI repeats the table above on every push, and the newest numbers are in the log of the run.

## What is measured

`Cortex/scripts/run_evals.py` uses the files in this folder, `Docs/`, as its library:

1. It makes a temporary workspace.
2. It reads, cuts and embeds every Markdown file with the **same code as production**.
3. It asks every question in `evals/questions.jsonl` (inside `Cortex/`).
4. It writes the result to `evals/results/` and deletes the workspace.

A question names the documents that answer it and quotes the sentence that does (`evidence`). Some questions have no answer in the documents (`answers: []`). A good system must say so.

If you change a document, a quoted sentence may be gone. Then change the question too.

## Search

```bash
cd Cortex
python scripts/run_evals.py retrieval                                     # needs a model key
python scripts/run_evals.py retrieval --strategies keyword,vector,hybrid  # needs PostgreSQL, and internet the first time
```

Four ways of searching get the same questions, so each part has to prove its worth: `keyword`, `vector`, `hybrid` (both, merged) and `hybrid_rerank` (production).

| Measure | Question it answers |
|---|---|
| `doc_hit` | Is a right document in the first 5 results? |
| `passage_hit` | Is the passage with the quoted sentence in the first 5? This is stricter and matters more, because the model reads passages |
| `doc_recall` | If several documents are needed, how many were found? |
| `mrr` | How high is the first right document? 1 is the first place, 0.5 the second |

**Read the numbers with care.** With few questions, luck is large. So `doc_hit` comes with a 95 % interval (Wilson). If the intervals of two ways overlap a lot, you do not know which is better. The report also counts how many questions a way fixes and how many it breaks compared with `vector`.

When the reranker fails, production quietly keeps the merged order. In an evaluation that would hide a problem, so these cases are counted.

## Answers

```bash
python scripts/run_evals.py answers --limit 20
```

The production chat code answers, and a model then grades each answer (a "judge").

| Measure | Meaning |
|---|---|
| `correct` | The answer says the same as the reference answer |
| `faithfulness` | The share of statements in the answers that the sources support. Low means invented facts |
| `cites_evidence` | A cited source really holds the quoted sentence. No model is needed for this one |
| `wrongly_refused` | It said "not in the sources", but it was |
| `refused_unanswerable` | It said so when the answer was really not there |

**A judge is a model, and it makes mistakes.** By default it is the same model that wrote the answers, which may be too kind to itself. Use `--judge-model` for another one. To check the judge, open the result file, set `human_correct` to `true` or `false` for some cases, and run:

```bash
python scripts/run_evals.py agreement evals/results/<file>.json
```

It prints how often the judge and you agree. Do not quote a score before you have done this.

## Run it on GitHub

Start the workflow **Evals** by hand and choose `retrieval` or `answers`. It needs the repository secret `NVIDIA_API_KEY`. It is slow on the free tier, because the script waits 1.5 seconds between two questions, and between an answer and its grade. The workflow stops after 2 hours; a limit on the number of questions makes it shorter. The results are kept as a file of the run.

Each result file holds the commit, the model names and a hash of the questions and of the documents. Compare two runs only when both hashes are the same.

## When to run it

Before and after a change to chunk size, the number of results, the reranker, the prompt or a model. Change one thing at a time.

## Limits

- The library is small, in English, and written by the same people who wrote the questions.
- All files are Markdown. Nothing here measures how well PDF or DOCX files are read.
- The quality of the knowledge graph and of agents is not measured.
