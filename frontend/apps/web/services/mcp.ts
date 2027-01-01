/**
 * The tools the Cortex MCP server offers, for the settings page. A hand-kept copy of `TOOLS`
 * in the backend's `src/mcp/application/tools.py`: change both together.
 */

export interface McpTool {
  name: string
  description: string
  /** Viewers cannot use it. */
  needsMember?: boolean
}

export const MCP_TOOLS: ReadonlyArray<McpTool> = [
  {
    name: "search_documents",
    description: "Search the workspace's documents by meaning and keywords.",
  },
  {
    name: "ask_knowledge_base",
    description: "Answer a question from the workspace's documents, with citations.",
  },
  {
    name: "list_documents",
    description: "List the workspace's documents, newest first.",
  },
  {
    name: "get_document",
    description: "Get one document's details and text.",
  },
  {
    name: "upload_document",
    description: "Add a text document to the workspace. It is searchable once indexed.",
    needsMember: true,
  },
  {
    name: "graph_search",
    description: "Find entities and their relationships in the knowledge graph.",
  },
  {
    name: "run_agent",
    description: "Run one of the workspace's agents on a task and return its answer.",
    needsMember: true,
  },
  {
    name: "get_agent_run",
    description: "Get a past agent run: its steps, tool calls and output.",
  },
]
