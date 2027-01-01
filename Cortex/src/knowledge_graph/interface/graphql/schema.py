"""Read-only GraphQL view of the knowledge graph. Writes go through REST."""

from __future__ import annotations

import strawberry
from strawberry.extensions import MaxAliasesLimiter, QueryDepthLimiter
from strawberry.fastapi import GraphQLRouter

from src.core.config import settings
from src.knowledge_graph.interface.graphql.resolvers import (
    GraphEntityGraphQL,
    GraphPathGraphQL,
    RelationshipGraphQL,
    _get_kg_context,
    resolve_entities,
    resolve_entity,
    resolve_neighbors,
    resolve_path,
    resolve_related_entities,
    resolve_relationships,
)


@strawberry.type
class Query:
    entity: GraphEntityGraphQL | None = strawberry.field(resolver=resolve_entity)
    entities: list[GraphEntityGraphQL] = strawberry.field(resolver=resolve_entities)
    relationships: list[RelationshipGraphQL] = strawberry.field(resolver=resolve_relationships)
    neighbors: list[GraphEntityGraphQL] = strawberry.field(resolver=resolve_neighbors)
    path: GraphPathGraphQL | None = strawberry.field(resolver=resolve_path)
    related_entities: list[GraphEntityGraphQL] = strawberry.field(resolver=resolve_related_entities)


schema = strawberry.Schema(
    query=Query,
    # One request must not multiply itself into hundreds of queries.
    extensions=[
        lambda: QueryDepthLimiter(max_depth=5),
        lambda: MaxAliasesLimiter(max_alias_count=10),
    ],
)
graphql_router = GraphQLRouter(
    schema,
    context_getter=_get_kg_context,
    graphql_ide=None if settings.ENVIRONMENT.lower() == "production" else "graphiql",
)

__all__ = ["schema", "graphql_router", "Query"]
