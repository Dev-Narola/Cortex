import { AgentRunView } from "./AgentRunView"

interface PageProps {
  params: Promise<{ agentId: string; runId: string }>
}

export const metadata = { title: "Agent run" }

export default async function AgentRunPage({ params }: PageProps) {
  return <AgentRunView {...(await params)} />
}
