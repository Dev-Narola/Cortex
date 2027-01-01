# @cortex/api-client

A small wrapper around `fetch` for the Cortex API. It knows nothing about React or about single endpoints; those are in `apps/web/services`.

`src/runtime.ts` has:

- `ApiClient` with `get`, `post`, `patch`, `delete` and `request`.
- `ApiError`, with the status and the body of the answer.
- `messageFromBody`, which takes the readable text out of an error.

What it does for every request:

1. It adds `Authorization: Bearer ...`. It never sends cookies.
2. On `401` it asks the app for new tokens **once** and repeats the request. It does not do this for `/api/v1/auth/`, where `401` means a wrong password.
3. On `429` it tells the app, with the waiting time from `Retry-After`.
4. On any other error it throws an `ApiError`.

The web app makes one client, in `apps/web/lib/auth/api-client.ts`. Use that one, so that all requests share one refresh.
