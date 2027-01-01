# @cortex/config

The settings of the web app.

- `src/env.ts`: `publicEnv`, the three `NEXT_PUBLIC_*` values. They are checked with Zod when the app loads, so a wrong address fails at once with a clear message.
- `src/api.ts`: `apiConfig`, the base address and the few API paths that more than one file needs. Other paths are in `apps/web/services`.

To add a value, write it in `env.ts` **two times**: in the schema and in the list below it. Next.js puts each value into the code at build time and only finds names that are written out.

Everything here can be read by any visitor. Never add a secret.
