import uuid
from dataclasses import dataclass, field
from typing import Any


@dataclass
class SearchResult:
    """
    One chunk that a search found.

    ``score`` comes from the search that found the chunk, and is the fused score
    after fusion. A rerank sets only ``rerank_score``.
    """
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    tenant_id: uuid.UUID
    content: str
    score: float
    source_type: str  # "vector", "keyword" or "fusion"
    document_title: str | None = None
    chunk_index: int = 0
    metadata: dict[str, Any] = field(default_factory=dict)

    vector_score: float = 0.0
    keyword_score: float = 0.0
    fusion_score: float = 0.0
    rerank_score: float = 0.0
