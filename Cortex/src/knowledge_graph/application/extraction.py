"""Entity and relationship extraction for the knowledge graph.

Per chunk: one LLM call names the entities, a second one connects them. The
pipeline merges the results across chunks and stores them.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
from abc import ABC, abstractmethod
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from typing import Any

from src.core.llm import LLMProvider
from src.knowledge_graph.domain.entities import GraphEntity, GraphRelationship
from src.knowledge_graph.domain.exceptions import GraphExtractionFailed
from src.knowledge_graph.domain.value_objects import EntityType, RelationshipType
from src.shared.exceptions import ValidationException

logger = logging.getLogger(__name__)


# The prompt already asks the model to skip these; this catches what it misses.
DEFAULT_STOP_WORDS: frozenset[str] = frozenset(
    {
        "a", "an", "and", "are", "as", "at", "be", "by", "for",
        "from", "has", "have", "in", "is", "it", "its", "of",
        "on", "or", "that", "the", "this", "to", "was", "were",
        "will", "with", "we", "you", "your", "our", "they",
        "them", "i", "me", "my", "he", "she", "his", "her",
        "but", "not", "no", "so", "if", "then", "than", "also",
    }
)


# Other words a model may use for the entity types it was asked for.
_TYPE_HINTS: dict[str, EntityType] = {
    "person": EntityType.PERSON,
    "people": EntityType.PERSON,
    "human": EntityType.PERSON,
    "organization": EntityType.ORGANIZATION,
    "organisation": EntityType.ORGANIZATION,
    "company": EntityType.ORGANIZATION,
    "tech": EntityType.TECHNOLOGY,
    "technology": EntityType.TECHNOLOGY,
    "tool": EntityType.TECHNOLOGY,
    "library": EntityType.TECHNOLOGY,
    "framework": EntityType.TECHNOLOGY,
    "language": EntityType.TECHNOLOGY,
    "project": EntityType.PROJECT,
    "product": EntityType.PRODUCT,
    "location": EntityType.LOCATION,
    "place": EntityType.LOCATION,
    "concept": EntityType.CONCEPT,
    "idea": EntityType.CONCEPT,
    "document": EntityType.DOCUMENT,
    "file": EntityType.DOCUMENT,
}


# The same for relationship labels.
_REL_HINTS: dict[str, RelationshipType] = {
    "created": RelationshipType.CREATED,
    "creates": RelationshipType.CREATED,
    "builds": RelationshipType.CREATED,
    "uses": RelationshipType.USES,
    "uses_by": RelationshipType.USES,
    "owns": RelationshipType.OWNS,
    "owned_by": RelationshipType.OWNS,
    "depends_on": RelationshipType.DEPENDS_ON,
    "depends": RelationshipType.DEPENDS_ON,
    "located_in": RelationshipType.LOCATED_IN,
    "in": RelationshipType.LOCATED_IN,
    "works_on": RelationshipType.WORKS_ON,
    "works": RelationshipType.WORKS_ON,
    "related_to": RelationshipType.RELATED_TO,
    "related": RelationshipType.RELATED_TO,
}


# Relationships with a lower confidence are dropped.
DEFAULT_RELATIONSHIP_CONFIDENCE_THRESHOLD: float = 0.80


@dataclass(frozen=True, slots=True)
class EntityCandidate:
    """A single entity candidate from the LLM."""

    name: str
    entity_type: str
    description: str = ""


@dataclass(frozen=True, slots=True)
class RelationshipCandidate:
    """A single relationship candidate from the LLM."""

    source_name: str
    target_name: str
    relationship_type: str
    confidence: float = 1.0


class ExtractionProvider(ABC):
    """What the services need from a model; tests use a rule-based one."""

    @abstractmethod
    async def extract_entities(
        self, text: str
    ) -> list[EntityCandidate]:
        """Return the entities the model saw in ``text``."""

    @abstractmethod
    async def extract_relationships(
        self,
        text: str,
        entities: Sequence[EntityCandidate],
    ) -> list[RelationshipCandidate]:
        """Return the edges the model sees between the given entities."""


class LLMExtractionProvider(ExtractionProvider):
    """Asks the configured LLM, at temperature 0 to keep a re-run close to the last one."""

    SYSTEM_ENTITY = (
        "You are a precise entity extractor for a knowledge graph. "
        "Given a chunk of text, return ONLY a JSON object of the form "
        "{\"entities\": [{\"name\": \"...\", \"entity_type\": \"...\", "
        "\"description\": \"...\"}, ...]}. The entity_type must be one "
        f"of: {', '.join(t.value for t in EntityType)}. "
        "Ignore stop words, punctuation, and generic verbs. "
        "Do not invent entities that do not appear in the text. "
        "If the chunk has no entities, return {\"entities\": []}."
    )

    SYSTEM_RELATION = (
        "You are a precise relation extractor for a knowledge graph. "
        "Given a chunk of text and a list of entities that appear in it, "
        "return ONLY a JSON object of the form "
        "{\"relationships\": [{\"source_name\": \"...\", "
        "\"target_name\": \"...\", \"relationship_type\": \"...\", "
        "\"confidence\": 0.0}, ...]}. The relationship_type must be one "
        f"of: {', '.join(t.value for t in RelationshipType)}. "
        "confidence is between 0.0 and 1.0. "
        "If no relationships are present, return {\"relationships\": []}."
    )

    def __init__(self, llm: LLMProvider) -> None:
        self._llm = llm

    async def extract_entities(
        self, text: str
    ) -> list[EntityCandidate]:
        llm = self._llm
        result = await llm.generate(
            model="",  # the provider's default
            system=self.SYSTEM_ENTITY,
            messages=[{"role": "user", "content": text}],
            temperature=0.0,
            max_tokens=2048,
        )
        return _parse_entity_payload(result.output, context="entity")

    async def extract_relationships(
        self,
        text: str,
        entities: Sequence[EntityCandidate],
    ) -> list[RelationshipCandidate]:
        if not entities:
            return []
        llm = self._llm
        entity_list = ", ".join(e.name for e in entities)
        user = (
            f"Text: {text}\n\n"
            f"Entities present: {entity_list}\n\n"
            "Return the relationships between these entities "
            "that the text asserts."
        )
        result = await llm.generate(
            model="",  # the provider's default
            system=self.SYSTEM_RELATION,
            messages=[{"role": "user", "content": user}],
            temperature=0.0,
            max_tokens=2048,
        )
        return _parse_relationship_payload(
            result.output, context="relationship"
        )


def _parse_entity_payload(
    raw: str, *, context: str
) -> list[EntityCandidate]:
    """Read the entities from the model's answer; items without a name are skipped.

    Raises ``GraphExtractionFailed`` when the answer is not an object with an
    ``entities`` list.
    """
    payload = _coerce_json(raw)
    if not isinstance(payload, dict):
        raise GraphExtractionFailed(
            message=f"{context}: expected a JSON object at the top level",
            code=500,
            data={"raw_head": (raw or "")[:200]},
        )
    items = payload.get("entities")
    if not isinstance(items, list):
        raise GraphExtractionFailed(
            message=f"{context}: missing 'entities' array",
            code=500,
            data={"raw_head": (raw or "")[:200]},
        )
    out: list[EntityCandidate] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        name = (item.get("name") or "").strip()
        etype = (item.get("entity_type") or "").strip().lower()
        description = (item.get("description") or "").strip()
        if not name:
            continue
        out.append(
            EntityCandidate(
                name=name, entity_type=etype, description=description
            )
        )
    return out


def _parse_relationship_payload(
    raw: str, *, context: str
) -> list[RelationshipCandidate]:
    payload = _coerce_json(raw)
    if not isinstance(payload, dict):
        raise GraphExtractionFailed(
            message=f"{context}: expected a JSON object at the top level",
            code=500,
            data={"raw_head": (raw or "")[:200]},
        )
    items = payload.get("relationships")
    if not isinstance(items, list):
        raise GraphExtractionFailed(
            message=f"{context}: missing 'relationships' array",
            code=500,
            data={"raw_head": (raw or "")[:200]},
        )
    out: list[RelationshipCandidate] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        src = (item.get("source_name") or "").strip()
        tgt = (item.get("target_name") or "").strip()
        rtype = (item.get("relationship_type") or "").strip().lower()
        try:
            conf = float(item.get("confidence", 0.0) or 0.0)
        except (TypeError, ValueError):
            conf = 0.0
        if not src or not tgt or not rtype:
            continue
        out.append(
            RelationshipCandidate(
                source_name=src,
                target_name=tgt,
                relationship_type=rtype,
                confidence=conf,
            )
        )
    return out


def _coerce_json(raw: str) -> Any:
    """Parse the model's JSON, also inside markdown fences or prose.

    Returns ``None`` when no JSON can be read.
    """
    if not raw:
        return None
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        pass
    text = raw.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```\s*$", "", text)
    try:
        return json.loads(text)
    except (TypeError, ValueError):
        pass
    # Prose around the JSON: take the first balanced object or array.
    for opener, closer in (("{", "}"), ("[", "]")):
        start = text.find(opener)
        if start == -1:
            continue
        depth = 0
        for end in range(start, len(text)):
            ch = text[end]
            if ch == opener:
                depth += 1
            elif ch == closer:
                depth -= 1
                if depth == 0:
                    try:
                        return json.loads(text[start : end + 1])
                    except (TypeError, ValueError):
                        break
    return None


def normalise_name(name: str) -> str:
    """Trim spaces and enclosing punctuation, and collapse inner whitespace.

    The case is kept: "FastAPI" is the name to show.
    """
    if not name:
        return ""
    out = name.strip()
    while out and out[0] in "([{\"'":
        out = out[1:]
    while out and out[-1] in ")]}\"',.;:?":
        out = out[:-1]
    out = re.sub(r"\s+", " ", out)
    return out.strip()


def resolve_entity_type(hint: str) -> EntityType | None:
    """Map the model's type name to the enum, or ``None`` when it is unknown."""
    key = (hint or "").strip().lower()
    if not key:
        return None
    if key in _TYPE_HINTS:
        return _TYPE_HINTS[key]
    try:
        return EntityType(key)
    except ValueError:
        return None


def resolve_relationship_type(hint: str) -> RelationshipType | None:
    """Map the model's label to the enum, or ``None`` when it is unknown."""
    key = (hint or "").strip().lower()
    if not key:
        return None
    if key in _REL_HINTS:
        return _REL_HINTS[key]
    try:
        return RelationshipType(key)
    except ValueError:
        return None


class EntityExtractionService:
    """Turns a chunk of text into clean entities. It stores nothing.

    Stop words are dropped, names are normalised, and a name counts once per
    chunk. An unknown type becomes ``CONCEPT``.
    """

    def __init__(
        self,
        provider: ExtractionProvider,
        *,
        stop_words: frozenset[str] = DEFAULT_STOP_WORDS,
    ) -> None:
        self._provider = provider
        self._stop = frozenset(w.lower() for w in stop_words)

    async def extract_entities(
        self,
        text: str,
        *,
        tenant_id: uuid.UUID,
    ) -> list[GraphEntity]:
        """Ask the model for entities and return them, not yet stored.

        Raises ``GraphExtractionFailed`` for any provider error.
        """
        if not isinstance(text, str) or not text.strip():
            raise ValidationException(
                message="text must be a non-empty string",
                code=400,
                data={"field": "text"},
            )
        if not isinstance(tenant_id, uuid.UUID):
            raise ValidationException(
                message="tenant_id must be a UUID",
                code=400,
                data={"field": "tenant_id"},
            )

        try:
            candidates = await self._provider.extract_entities(text)
        except GraphExtractionFailed:
            raise
        except Exception as exc:  # noqa: BLE001 - any provider failure is an extraction failure
            raise GraphExtractionFailed(
                message="entity extraction provider failed",
                code=500,
                data={"error": str(exc)},
            ) from exc

        return self._build_entities(candidates, tenant_id=tenant_id)

    def _build_entities(
        self,
        candidates: Sequence[EntityCandidate],
        *,
        tenant_id: uuid.UUID,
    ) -> list[GraphEntity]:
        """Clean the candidates; names that differ only in case are one entity."""
        seen: dict[str, GraphEntity] = {}
        for cand in candidates:
            name = normalise_name(cand.name)
            if not name or len(name) > 255:
                continue
            if name.lower() in self._stop:
                continue
            etype = resolve_entity_type(cand.entity_type) or EntityType.CONCEPT
            key = name.lower()
            if key in seen:
                continue
            seen[key] = GraphEntity.create(
                tenant_id=tenant_id,
                name=name,
                entity_type=etype,
                description=(cand.description or "")[:500],
            )
        return [seen[k] for k in sorted(seen)]


class RelationshipExtractionService:
    """Turns a chunk and its entities into relationships. It stores nothing.

    Relationships below the confidence threshold and self-loops are dropped.
    An unknown label becomes ``RELATED_TO``.
    """

    def __init__(
        self,
        provider: ExtractionProvider,
        *,
        confidence_threshold: float = DEFAULT_RELATIONSHIP_CONFIDENCE_THRESHOLD,
    ) -> None:
        self._provider = provider
        self._threshold = float(confidence_threshold)

    async def extract_relationships(
        self,
        text: str,
        entities: Sequence[GraphEntity],
    ) -> list[GraphRelationship]:
        """Ask the model for relationships and return them, not yet stored.

        All entities must belong to one tenant; the relationships get its id.
        Raises ``GraphExtractionFailed`` for any provider error.
        """
        if not isinstance(text, str) or not text.strip():
            raise ValidationException(
                message="text must be a non-empty string",
                code=400,
                data={"field": "text"},
            )
        if not entities:
            return []
        if any(e.tenant_id != entities[0].tenant_id for e in entities):
            raise ValidationException(
                message="all entities must belong to the same tenant",
                code=400,
                data={"field": "entities"},
            )
        tenant_id = entities[0].tenant_id

        # The model works with names; they become ids again below.
        name_to_entity = {e.name: e for e in entities}
        candidates_input = [
            EntityCandidate(name=e.name, entity_type=e.entity_type.value)
            for e in entities
        ]
        try:
            candidates = await self._provider.extract_relationships(
                text, candidates_input
            )
        except GraphExtractionFailed:
            raise
        except Exception as exc:  # noqa: BLE001
            raise GraphExtractionFailed(
                message="relationship extraction provider failed",
                code=500,
                data={"error": str(exc)},
            ) from exc

        return self._build_relationships(
            candidates,
            tenant_id=tenant_id,
            name_to_entity=name_to_entity,
        )

    def _build_relationships(
        self,
        candidates: Sequence[RelationshipCandidate],
        *,
        tenant_id: uuid.UUID,
        name_to_entity: dict[str, GraphEntity],
    ) -> list[GraphRelationship]:
        """Clean the candidates.

        A name that is not in ``name_to_entity`` was invented by the model, so
        its relationship is dropped.
        """
        out: list[GraphRelationship] = []
        for cand in candidates:
            src_name = normalise_name(cand.source_name)
            tgt_name = normalise_name(cand.target_name)
            src = name_to_entity.get(src_name)
            tgt = name_to_entity.get(tgt_name)
            if src is None or tgt is None:
                continue
            if src.id == tgt.id:
                continue
            if cand.confidence < self._threshold:
                continue
            rtype = resolve_relationship_type(cand.relationship_type)
            if rtype is None:
                rtype = RelationshipType.RELATED_TO
            try:
                rel = GraphRelationship.create(
                    tenant_id=tenant_id,
                    source_entity_id=src.id,
                    target_entity_id=tgt.id,
                    relationship_type=rtype,
                    confidence=cand.confidence,
                )
            except ValidationException:
                # Better to lose one bad edge than the whole chunk.
                continue
            out.append(rel)
        out.sort(
            key=lambda r: (
                str(r.source_entity_id),
                str(r.target_entity_id),
                r.relationship_type.value,
            )
        )
        return out


@dataclass
class ExtractionMetrics:
    """Counts for one document; the worker returns them as the job result."""

    chunks_processed: int = 0
    entities_extracted: int = 0
    entities_deduped: int = 0
    relationships_extracted: int = 0
    relationships_deduped: int = 0
    failed_chunks: int = 0

    def as_dict(self) -> dict[str, int]:
        return {
            "chunks_processed": self.chunks_processed,
            "entities_extracted": self.entities_extracted,
            "entities_deduped": self.entities_deduped,
            "relationships_extracted": self.relationships_extracted,
            "relationships_deduped": self.relationships_deduped,
            "failed_chunks": self.failed_chunks,
        }


@dataclass
class ExtractionResult:
    """What one run stored for a document, with its counts."""

    document_id: uuid.UUID
    tenant_id: uuid.UUID
    entities: list[GraphEntity] = field(default_factory=list)
    relationships: list[GraphRelationship] = field(default_factory=list)
    metrics: ExtractionMetrics = field(default_factory=ExtractionMetrics)


# shortcut: only the start of a long document is graphed (two calls per chunk on
# a 40-requests-a-minute key), raise when the LLM plan allows more.
MAX_CHUNKS_PER_DOCUMENT = 30

# This many failed chunks in a row means the provider is down, not the text odd.
MAX_CONSECUTIVE_FAILURES = 3


class GraphExtractionPipeline:
    """Extracts one document's chunks and stores the merged graph."""

    def __init__(
        self,
        db: Any,
        entity_service: EntityExtractionService,
        relationship_service: RelationshipExtractionService,
    ) -> None:
        self._db = db
        self._entity_service = entity_service
        self._relationship_service = relationship_service

    async def extract_for_document(
        self,
        *,
        tenant_id: uuid.UUID,
        document_id: uuid.UUID,
    ) -> ExtractionResult:
        """Raises ``GraphExtractionFailed`` when the provider keeps failing.

        What was extracted until then is stored.
        """
        from src.ingestion.infrastructure.models import (
            DocumentChunkModel,
        )

        if not isinstance(tenant_id, uuid.UUID):
            raise ValidationException(
                message="tenant_id must be a UUID",
                code=400,
                data={"field": "tenant_id"},
            )
        if not isinstance(document_id, uuid.UUID):
            raise ValidationException(
                message="document_id must be a UUID",
                code=400,
                data={"field": "document_id"},
            )

        chunks = (
            self._db.query(DocumentChunkModel)
            .filter(
                DocumentChunkModel.tenant_id == tenant_id,
                DocumentChunkModel.document_id == document_id,
            )
            .order_by(DocumentChunkModel.chunk_index.asc())
            .limit(MAX_CHUNKS_PER_DOCUMENT)
            .all()
        )

        result = ExtractionResult(document_id=document_id, tenant_id=tenant_id)

        # Entities stored or reused so far, by (lower-case name, type), so the
        # next chunk with the same name uses the same row.
        by_name: dict[tuple[str, str], GraphEntity] = {}

        from src.knowledge_graph.infrastructure.repositories import (
            GraphEntityRepository,
            GraphRelationshipRepository,
        )

        entity_repo = GraphEntityRepository(self._db)
        rel_repo = GraphRelationshipRepository(self._db)

        # No transaction may stay open across an ``await``. KG jobs share the
        # worker's event loop and these repository calls are sync: an INSERT that
        # waits for a row lock of another job blocks the loop, so that job can
        # never commit. This is a permanent deadlock. So every write commits
        # before the next LLM call. Chunks are copied to plain values first,
        # because reading an expired ORM row after a commit opens a transaction
        # again.
        chunk_rows = [(c.id, c.content) for c in chunks]
        self._db.commit()

        def _persist(entity: GraphEntity) -> tuple[GraphEntity, bool]:
            """Return (row, created). Existing rows are reused."""
            existing = entity_repo.get_by_name(
                tenant_id=tenant_id, name=entity.name, entity_type=entity.entity_type
            )
            if existing is not None:
                self._db.commit()
                return existing, False
            try:
                persisted = entity_repo.create(entity)
                self._db.commit()
                return persisted, True
            except Exception:  # noqa: BLE001 - lost a race; the repo rolled back this insert only
                self._db.rollback()
                existing = entity_repo.get_by_name(
                    tenant_id=tenant_id, name=entity.name, entity_type=entity.entity_type
                )
                self._db.commit()
                if existing is None:
                    raise
                return existing, False

        failures_in_a_row = 0

        def _chunk_failed(step: str, chunk_id: uuid.UUID, exc: GraphExtractionFailed) -> None:
            nonlocal failures_in_a_row
            self._db.commit()  # the provider bills a failed call too
            failures_in_a_row += 1
            result.metrics.failed_chunks += 1
            logger.warning(
                "graph_extraction.%s_failed",
                step,
                extra={
                    "document_id": str(document_id),
                    "chunk_id": str(chunk_id),
                    "error": exc.message,
                },
            )
            if failures_in_a_row >= min(MAX_CONSECUTIVE_FAILURES, len(chunk_rows)):
                raise exc

        for chunk_id, chunk_content in chunk_rows:
            result.metrics.chunks_processed += 1
            chunk_entities: list[GraphEntity] = []
            try:
                chunk_entities = await self._entity_service.extract_entities(
                    chunk_content, tenant_id=tenant_id
                )
                self._db.commit()  # the call's usage event
            except GraphExtractionFailed as exc:
                _chunk_failed("entity", chunk_id, exc)
                continue

            # Relationships must point at the stored rows: a reused entity has
            # the id of its row, not the id the extractor just made.
            persisted_for_chunk: list[GraphEntity] = []
            for entity in chunk_entities:
                key = (entity.name.lower(), entity.entity_type.value)
                if key in by_name:
                    result.metrics.entities_deduped += 1
                else:
                    row, created = _persist(replace(entity, source_chunk_id=chunk_id))
                    by_name[key] = row
                    if created:
                        result.entities.append(row)
                        result.metrics.entities_extracted += 1
                    else:
                        result.metrics.entities_deduped += 1
                if by_name[key] not in persisted_for_chunk:
                    persisted_for_chunk.append(by_name[key])

            try:
                chunk_rels = (
                    await self._relationship_service.extract_relationships(
                        chunk_content, persisted_for_chunk
                    )
                )
            except GraphExtractionFailed as exc:
                _chunk_failed("relationship", chunk_id, exc)
                continue

            failures_in_a_row = 0
            self._db.commit()  # the call's usage event
            for rel in chunk_rels:
                try:
                    persisted = rel_repo.create(replace(rel, source_chunk_id=chunk_id))
                    self._db.commit()
                except Exception:  # noqa: BLE001 - duplicate relationship is the expected case
                    self._db.rollback()
                    result.metrics.relationships_deduped += 1
                    continue
                result.relationships.append(persisted)
                result.metrics.relationships_extracted += 1

        logger.info(
            "graph_extraction.document_complete",
            extra={
                "document_id": str(document_id),
                "tenant_id": str(tenant_id),
                **result.metrics.as_dict(),
            },
        )
        return result


__all__ = [
    "DEFAULT_RELATIONSHIP_CONFIDENCE_THRESHOLD",
    "DEFAULT_STOP_WORDS",
    "EntityCandidate",
    "EntityExtractionService",
    "ExtractionMetrics",
    "ExtractionProvider",
    "ExtractionResult",
    "GraphExtractionPipeline",
    "LLMExtractionProvider",
    "RelationshipCandidate",
    "RelationshipExtractionService",
    "normalise_name",
    "resolve_entity_type",
    "resolve_relationship_type",
]
