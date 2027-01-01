# Knowledge graph

Search finds passages. It does not tell how two things are connected when the connection is spread over several documents. The knowledge graph stores that part: **entities** (nodes) and **relationships** (edges), for example `Cortex -> uses -> PostgreSQL`.

## What it is used for

- The graph explorer in the web app, at `/app/graph`.
- Facts for agents. Matching relationships are put before the user's message in an agent run.
- The MCP tool `graph_search`.

Normal search and chat do **not** use the graph.

## Data

Entity types: `person`, `organization`, `technology`, `project`, `product`, `location`, `concept`, `document`. An unknown type becomes `concept`.

Relationship types: `created`, `uses`, `owns`, `depends_on`, `located_in`, `works_on`, `related_to`. An unknown type becomes `related_to`, because dropping the edge would lose information.

The two tables are `kg_entities` and `kg_relations`. An entity is unique by workspace, name and type. A relationship has a direction and a `confidence` from 0 to 1. Both point to the chunk they came from. When that chunk is deleted, the entity stays and only the pointer becomes empty, because another document may have named the same entity.

There is no graph database. PostgreSQL is enough, because every question here is "what is connected to this entity, a few steps away". A graph database would be one more service on a small server.

## How entities are found

After a document is indexed, the worker runs `graph_extraction_task`. For each chunk:

1. The model is asked for the entities in the text, as JSON.
2. Names are cleaned. Common words and names longer than 255 characters are dropped.
3. The model is asked which of these entities are connected.
4. An edge is dropped when its confidence is below 0.80, when it points to itself, or when it names an entity that step 1 did not find. The last rule removes invented names.

The code is in `Cortex/src/knowledge_graph/application/extraction.py`.

**Only the first 30 chunks of a document are read** (`MAX_CHUNKS_PER_DOCUMENT`). Each chunk needs two model calls, and the free model tier allows about 40 calls a minute. A long document is therefore only partly in the graph.

**When the model fails.** One bad chunk is skipped. Three failed chunks in a row mean that the model service is down: the job stops and is tried again later, with a longer wait each time. What was found until then is kept. Running the job twice does not make doubles.

The graph is built from a model's reading of a text. It can be wrong or incomplete. Nobody checks it by hand, and its quality has not been measured.

## API

All paths start with `/api/v1/graph`. Every role may read. Every query is limited to the workspace of the caller.

| Request | Result |
|---|---|
| `GET /entities?query=&type=&limit=&offset=` | Entities whose name contains the text |
| `GET /entities/{id}` | One entity |
| `GET /entities/{id}/neighbors?direction=&type=` | Entities one step away |
| `GET /relationships?entity_id=&type=` | Relationships of one entity, or of the workspace |
| `GET /path?source=&target=&max_depth=` | A shortest path. `max_depth` is 1 to 5, default 3. `404` when there is none |
| `GET /search?query=` | Entities by name, with up to 20 relationships each |
| `POST /extract/{document_id}` | Build the graph of a document again. Admins only. Answers `202` and runs in the worker |

`limit` is at most 200. The path search follows only the 100 most confident edges of each entity, so one very connected entity cannot make it slow.

`POST /graphql` offers the same reads: `entity`, `entities`, `relationships`, `neighbors`, `path` and `relatedEntities`. It has no writes. A query may be 5 levels deep and may use 10 aliases, so one request cannot turn into hundreds of queries. The GraphiQL page is off in production.

## The explorer in the browser

`frontend/apps/web/components/graph` draws the graph in 3D with `three` and `@react-three/fiber`. This library is large, so it is loaded only on the graph page ([ADR 0031](adr/0031-react-three-fiber-for-knowledge-graph.md)).

A flat 2D version is used on a screen narrower than 768 pixels, when the user asked the system for less motion, or on a device with one processor core. The page starts with the first 150 entities by name and the 200 newest relationships, and says so; search finds the others. In a picture with more than 24 entities, a name appears only when you point at its entity or select it.
