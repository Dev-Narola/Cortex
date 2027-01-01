# ADR 0031: React Three Fiber for the graph page

- Status: accepted
- Date: 2026-08-19, corrected 2026-12-30

## Context

The graph page shows entities and their connections in 3D. Browsers draw 3D with WebGL, which is hard to use directly. The rest of the web app is React.

## Decision

Use `three` (the common 3D library) with `@react-three/fiber`, which lets React describe a 3D scene, and `@react-three/drei`, which has ready parts such as camera control and text labels.

Because `three` is large:

- It is loaded **only on the graph page**, with `next/dynamic` and without rendering on the server.
- The scene is drawn only when something changes (`frameloop="demand"`), so a still picture uses no battery.
- The start view draws at most 150 entities and 200 relationships, and the API never returns more than 200 in one list.

**3D is not for everybody.** A flat drawing (SVG) is used on a narrow screen, when the user asked for less motion, and on a very weak device. The rule is in `frontend/apps/web/lib/graph/graph-capability.ts`.

## Why not the alternatives

- **Only `three`**: we would write by hand how React state and the scene stay equal.
- **A 2D library such as Cytoscape or React Flow**: smaller, and often easier to read. It is honest to say that 3D was chosen because it looks good. The information is the same in 2D.

## Consequences

- There are two drawings to look after. Both use the same data and the same detail panel.
- A canvas says nothing to a screen reader, so the search and the detail panel are normal HTML.
- The versions of `three`, `@react-three/fiber` and React depend on each other. Update them together.
