import uuid

from src.retrieval.domain.entities import SearchResult


class ReciprocalRankFusion:
    """
    Merges the vector and the keyword results with Reciprocal Rank Fusion.

    It uses only the rank of a result: cosine similarity and ``ts_rank`` are on
    different scales, so their values cannot be compared.
    """

    def __init__(self, k: int = 60):
        """A larger ``k`` makes the top ranks count less."""
        self.k = k

    def fuse(
        self,
        vector_results: list[SearchResult],
        keyword_results: list[SearchResult],
        limit: int = 10,
    ) -> list[SearchResult]:
        """
        Return one list, best first. A chunk scores the sum of
        ``1 / (k + rank)`` over the lists it is in.
        """
        fused_scores: dict[uuid.UUID, float] = {}
        merged_results: dict[uuid.UUID, SearchResult] = {}

        for rank, result in enumerate(vector_results, start=1):
            chunk_id = result.chunk_id
            score = 1.0 / (self.k + rank)
            fused_scores[chunk_id] = fused_scores.get(chunk_id, 0.0) + score

            if chunk_id not in merged_results:
                merged_results[chunk_id] = result
            merged_results[chunk_id].vector_score = result.score

        for rank, result in enumerate(keyword_results, start=1):
            chunk_id = result.chunk_id
            score = 1.0 / (self.k + rank)
            fused_scores[chunk_id] = fused_scores.get(chunk_id, 0.0) + score

            if chunk_id not in merged_results:
                merged_results[chunk_id] = result
            else:
                merged_results[chunk_id].keyword_score = result.score

        final_results: list[SearchResult] = []
        for chunk_id, fusion_score in fused_scores.items():
            result = merged_results[chunk_id]
            result.fusion_score = fusion_score
            result.score = fusion_score
            result.source_type = "fusion"
            final_results.append(result)

        final_results.sort(key=lambda x: x.fusion_score, reverse=True)

        return final_results[:limit]
