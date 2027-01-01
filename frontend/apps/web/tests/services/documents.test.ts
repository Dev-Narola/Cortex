import { expect, it, vi } from "vitest"

import { deleteDocument, reprocessDocument, uploadDocument } from "@/services/documents"

const api = { post: vi.fn(), delete: vi.fn() }

vi.mock("@/lib/auth/api-client", () => ({ getApiClient: () => api }))

it("sends the file as form data and passes the abort signal on", async () => {
  const { signal } = new AbortController()
  const file = new File(["x"], "notes.md")
  await uploadDocument({ file, signal })
  const [path, body, options] = api.post.mock.lastCall ?? []
  expect(path).toBe("/api/v1/documents")
  expect((body as FormData).get("file")).toMatchObject({ name: "notes.md" })
  expect(options).toEqual({ signal })
})

it("retries a failed document on another route than an indexed one", async () => {
  await reprocessDocument({ id: "d-1", retry: false })
  expect(api.post).toHaveBeenLastCalledWith("/api/v1/documents/d-1/reprocess")
  await reprocessDocument({ id: "d-1", retry: true })
  expect(api.post).toHaveBeenLastCalledWith("/api/v1/documents/d-1/retry")
})

it("escapes the id", async () => {
  await deleteDocument("a/b")
  expect(api.delete).toHaveBeenCalledWith("/api/v1/documents/a%2Fb")
})
