"""The agent tool that searches the tenant's documents."""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from typing import Any

from src.tools.domain.interfaces import BaseTool

SearchDocuments = Callable[..., Awaitable[list[dict[str, Any]]]]

# Five passages of this size per call keep a multi-step run inside the
# model's context window.
_PASSAGE_CHARS = 2_000


class DocumentSearchTool(BaseTool):
    name = "search_documents"

    def __init__(self, tenant_id: uuid.UUID, search: SearchDocuments) -> None:
        self._tenant_id = tenant_id
        self._search = search

    def describe(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "description": (
                "Search the workspace's uploaded documents. Returns the most relevant "
                "passages with their document titles. Search again with other words if "
                "the passages do not answer the question."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "What to look for."},
                },
                "required": ["query"],
            },
        }

    async def execute(self, query: str) -> list[dict[str, Any]]:
        hits = await self._search(self._tenant_id, query, limit=5)
        return [
            {"document_title": hit["document_title"], "content": hit["content"][:_PASSAGE_CHARS]}
            for hit in hits
        ]


__all__ = ["DocumentSearchTool", "SearchDocuments"]
