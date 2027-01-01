import { render, screen } from "@testing-library/react"
import { expect, it } from "vitest"

import { DocumentIngestionProgress } from "@/components/documents/DocumentIngestionProgress"

it.each([
  ["pending", "Pending", "0"],
  ["parsing", "Parsing", "25"],
  ["chunking", "Chunking", "50"],
  ["embedding", "Embedding", "75"],
] as const)("%s shows its name and how far it is", (status, name, value) => {
  render(<DocumentIngestionProgress status={status} />)
  expect(screen.getByRole("progressbar", { name })).toHaveAttribute("aria-valuenow", value)
})
