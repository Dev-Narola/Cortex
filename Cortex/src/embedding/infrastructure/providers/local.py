"""``EmbeddingProvider`` that runs a small open model on this machine (ADR-0034).

No key, no cost, and nobody can switch it off. The Docker build runs this file to
put the model into the image, so it imports nothing from ``src``.
"""

from __future__ import annotations

import asyncio
import os
import threading
from functools import lru_cache

MODEL = "Snowflake/snowflake-arctic-embed-s"
REVISION = "e596f507467533e48a2e17c007f0e1dacc837b33"
# The model reads no more. Chunks are smaller than this (``DEFAULT_CHUNKING_CONFIG``).
_MAX_TOKENS = 512
# It was trained with this text before a question and nothing before a passage.
_QUESTION = "Represent this sentence for searching relevant passages: "
_TEXTS_AT_ONCE = 4  # more needs more memory and is not faster

# One batch at a time per process: two at once need twice the memory.
_lock = threading.Lock()


@lru_cache(maxsize=1)
def _load():
    """The tokenizer and the model, downloaded on first use if they are not here yet."""
    # Reports to Microsoft otherwise. Read only once, when the library is imported.
    os.environ["ORT_DISABLE_TELEMETRY"] = "1"
    import onnxruntime
    from huggingface_hub import hf_hub_download
    from tokenizers import Tokenizer

    tokenizer = Tokenizer.from_pretrained(MODEL, revision=REVISION).compile()
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 1
    options.enable_cpu_mem_arena = False  # gives memory back after a large batch
    session = onnxruntime.InferenceSession(
        hf_hub_download(MODEL, "onnx/model_int8.onnx", revision=REVISION),
        options,
        providers=["CPUExecutionProvider"],
    )
    return tokenizer, session


def _embed(texts: list[str]) -> list[list[float]]:
    import numpy as np
    from tokenizers import Padding, Truncation

    with _lock:
        tokenizer, session = _load()
        encoded = tokenizer.encode_batch(
            texts, truncation=Truncation(_MAX_TOKENS), padding=Padding()
        )
        ids = np.array([e.ids for e in encoded], dtype=np.int64)
        mask = np.array([e.attention_mask for e in encoded], dtype=np.int64)
        hidden = session.run(
            None,
            {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)},
        )[0]
    # This model puts the meaning of the text into its first token.
    vectors: list[list[float]] = hidden[:, 0].tolist()
    return vectors


class LocalEmbeddingProvider:
    model = MODEL
    provider = "local"
    last_usage = None  # nothing to bill

    async def embed_text(self, text: str) -> list[float]:
        return (await asyncio.to_thread(_embed, [_QUESTION + text]))[0]

    async def embed_batch(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for i in range(0, len(texts), _TEXTS_AT_ONCE):
            vectors += await asyncio.to_thread(_embed, texts[i : i + _TEXTS_AT_ONCE])
        return vectors


if __name__ == "__main__":
    print(f"{MODEL}: {len(_embed(['ready'])[0])} numbers")
