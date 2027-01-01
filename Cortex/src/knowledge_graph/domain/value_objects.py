"""Value objects of the knowledge graph: the entity and relationship types, and a path."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class EntityType(str, Enum):
    """The kinds of node. There is no "other": an unknown value must fail.

    The UI has a style for each kind, so a new one needs a change there too.
    """

    PERSON = "person"
    ORGANIZATION = "organization"
    TECHNOLOGY = "technology"
    PROJECT = "project"
    PRODUCT = "product"
    LOCATION = "location"
    CONCEPT = "concept"
    DOCUMENT = "document"


class RelationshipType(str, Enum):
    """The kinds of edge.

    ``RELATED_TO`` is for a link whose label is not one of the others; dropping
    the edge would lose information.
    """

    CREATED = "created"
    USES = "uses"
    OWNS = "owns"
    DEPENDS_ON = "depends_on"
    LOCATED_IN = "located_in"
    WORKS_ON = "works_on"
    RELATED_TO = "related_to"


@dataclass(frozen=True, slots=True)
class GraphPath:
    """The entities on a path and the relationships that connect them.

    ``relationships[i]`` connects ``nodes[i]`` and ``nodes[i + 1]``.
    """

    nodes: tuple[Any, ...] = field(default_factory=tuple)
    """The entities along the path, in order.

    A path with ``depth == 0`` has exactly one node;
    a path with ``depth == k`` has ``k + 1`` nodes.
    """

    relationships: tuple[Any, ...] = field(default_factory=tuple)
    """The relationships along the path, in order.

    ``len(relationships) == len(nodes) - 1`` for any
    well-formed path. The constructor enforces this.
    """

    depth: int = 0
    """The number of edges in the path.

    Equal to ``len(relationships)`` for a well-formed
    path; the field is stored separately so callers
    that want ``min_depth`` queries do not have to
    compute it.
    """

    def __post_init__(self) -> None:
        if self.depth < 0:
            raise ValueError(f"depth must be >= 0, got {self.depth}")
        if len(self.relationships) != self.depth:
            raise ValueError(
                f"len(relationships) ({len(self.relationships)}) must "
                f"equal depth ({self.depth})"
            )
        if len(self.nodes) != self.depth + 1:
            raise ValueError(
                f"len(nodes) ({len(self.nodes)}) must equal "
                f"depth + 1 ({self.depth + 1})"
            )

    def to_dict(self) -> dict[str, Any]:
        """The path as plain data for the REST response."""
        return {
            "nodes": [_entity_id(n) for n in self.nodes],
            "relationships": [_relationship_id(r) for r in self.relationships],
            "depth": self.depth,
        }


def _entity_id(node: Any) -> dict[str, Any]:
    """The entity's fields that a client needs to draw a path."""
    return {
        "id": str(getattr(node, "id", "")),
        "name": getattr(node, "name", ""),
        "entity_type": _enum_value(getattr(node, "entity_type", "")),
        "tenant_id": str(getattr(node, "tenant_id", "")),
    }


def _relationship_id(rel: Any) -> dict[str, Any]:
    """The relationship's fields that a client needs to draw a path."""
    return {
        "id": str(getattr(rel, "id", "")),
        "type": _enum_value(getattr(rel, "relationship_type", "")),
        "source_entity_id": str(getattr(rel, "source_entity_id", "")),
        "target_entity_id": str(getattr(rel, "target_entity_id", "")),
        "confidence": getattr(rel, "confidence", 0.0),
    }


def _enum_value(value: Any) -> str:
    """Return ``.value`` for enums, and any other value as it is."""
    raw: str = getattr(value, "value", value)
    return raw


__all__ = [
    "EntityType",
    "GraphPath",
    "RelationshipType",
]
