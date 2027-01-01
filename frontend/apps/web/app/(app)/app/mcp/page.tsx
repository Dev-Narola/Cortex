import { redirect } from "next/navigation"

// The old address of the page.
export default function McpPage() {
  redirect("/app/settings/mcp")
}
