# Cortex web app

The website and the app, built with Next.js 15, React 19, TypeScript and Tailwind CSS 4. It talks to the Cortex API and holds no data of its own.

## Run it

You need Node.js 20 or newer, pnpm 10, and a running API ([Cortex/README.md](../Cortex/README.md)).

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local
pnpm dev          # http://localhost:3000
```

| Command | What it does |
|---|---|
| `pnpm lint`, `pnpm lint:fix` | Check and repair style with Biome |
| `pnpm typecheck` | TypeScript |
| `pnpm test:unit` | Vitest, for `apps/web` |
| `pnpm --filter @cortex/ui test:unit` | Vitest, for the components |
| `pnpm test:e2e` | Playwright. Needs a running API |
| `pnpm build` | Production build |

## Folders

| Path | What is there |
|---|---|
| `apps/web/app` | Pages. `(marketing)` is public, `(app)` needs a login |
| `apps/web/components` | Components, by feature |
| `apps/web/hooks` | Queries and actions, one file per feature |
| `apps/web/services` | Calls to the API and their types, one file per feature |
| `apps/web/lib` | Login, WebSocket, graph drawing, helpers |
| `packages/ui` | Shared components and design tokens ([README](packages/ui/README.md)) |
| `packages/api-client` | The fetch wrapper ([README](packages/api-client/README.md)) |
| `packages/config` | Checked settings ([README](packages/config/README.md)) |

A page asks a **hook**, the hook asks a **service**, and the service uses the **API client**. The types of the API are written by hand in `services`. Nothing makes them from the backend, so change both sides together.

## Data

- **Data from the server** lives in TanStack Query. It counts as fresh for 30 seconds. A failed read is tried again twice, except after a 4xx answer, which a second try cannot change. A failed change is never repeated, so nothing is sent two times. These rules are in `apps/web/lib/query/client.ts`.
- **State of the page**, such as an open panel, lives in the component or in a small Zustand store.
- The documents page loads up to 200 documents, then searches and sorts them in the browser, because the API cannot do that.

## Login

The tokens are kept in `sessionStorage`: a reload keeps you signed in, and closing the tab signs you out. A cookie, `cortex_auth_hint`, holds only the value `1`. It lets `apps/web/middleware.ts` send people to the login page early. It protects nothing: the API checks every request.

When the API answers `401`, the client gets new tokens once and repeats the request. If several requests fail together, they share one refresh. The reasons behind this are in [security.md](../Docs/security.md).

## Live updates

- **Chat** opens a WebSocket when you send a question. It does not reconnect by itself, because that would ask the question again.
- **Documents** share one WebSocket for status messages. If it fails, the page asks the API every 5 seconds while something is in progress.

## Settings

| Name | Local value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` |
| `NEXT_PUBLIC_WS_URL` | `ws://localhost:8000` |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` |

They become part of the built files. A change needs a new build, and a secret must never be put here.

## Production

Vercel builds `frontend/apps/web` after each push to `main`. It does not wait for the backend, so make API changes in two steps: first add the new thing to the backend, then use it here. The address of the web app must be in `CORS_ALLOWED_ORIGINS` of the API. Preview pages on other addresses therefore cannot reach the production API.

The web app sends no analytics events and has no tracking.

Colours, type and component rules are in the [design system](../Docs/frontend/design-system.md).
