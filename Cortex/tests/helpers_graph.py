"""A graph extraction provider without an LLM."""

from __future__ import annotations

import re
from collections.abc import Sequence

from src.knowledge_graph.application.extraction import (
    EntityCandidate,
    ExtractionProvider,
    RelationshipCandidate,
)

_CAPITALISED = re.compile(r"\b[A-Z][A-Za-z0-9.\-]+\b")


class RuleBasedExtractionProvider(ExtractionProvider):
    """Every capitalised word is an entity; all entities of a chunk are related."""

    def _extract_candidates(self, text: str) -> list[EntityCandidate]:
        """Sync body of :meth:`extract_entities`.

        Kept as a separate method so synchronous
        callers (e.g. tests inside a running event
        loop) can drive the rule-based path without
        ``asyncio.run`` deadlocking.
        """
        if not text:
            return []
        names: list[str] = []
        seen: set[str] = set()
        for match in _CAPITALISED.finditer(text):
            name = match.group(0).strip()
            if len(name) < 2:
                continue
            key = name.lower()
            if key in seen:
                continue
            seen.add(key)
            names.append(name)
        return [
            EntityCandidate(name=n, entity_type="concept")
            for n in names
        ]

    def _extract_relationship_candidates(
        self,
        text: str,
        entities: Sequence[EntityCandidate],
    ) -> list[RelationshipCandidate]:
        """Sync body of :meth:`extract_relationships`."""
        if not entities or not text:
            return []
        n = len(entities)
        confidence = max(0.0, 1.05 - 0.10 * n)
        out: list[RelationshipCandidate] = []
        for i in range(n):
            for j in range(n):
                if i == j:
                    continue
                out.append(
                    RelationshipCandidate(
                        source_name=entities[i].name,
                        target_name=entities[j].name,
                        relationship_type="related_to",
                        confidence=confidence,
                    )
                )
        return out

    async def extract_entities(
        self, text: str
    ) -> list[EntityCandidate]:
        return self._extract_candidates(text)

    async def extract_relationships(
        self,
        text: str,
        entities: Sequence[EntityCandidate],
    ) -> list[RelationshipCandidate]:
        return self._extract_relationship_candidates(text, entities)
