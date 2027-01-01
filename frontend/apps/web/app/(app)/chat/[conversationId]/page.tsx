import { ConversationView } from "./ConversationView"

export const metadata = { title: "Chat" }

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>
}) {
  const { conversationId } = await params
  return <ConversationView conversationId={conversationId} />
}
