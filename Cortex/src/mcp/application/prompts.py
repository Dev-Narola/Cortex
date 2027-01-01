"""Prompt templates offered to MCP clients. Each has one argument."""

from __future__ import annotations

from typing import Any

# name: (description, argument, what the argument is, template)
PROMPTS: dict[str, tuple[str, str, str, str]] = {
    "summarize_document": (
        "Summarise one document from the workspace",
        "document_title",
        "Title of the document",
        "Use the search_documents tool to read '{document_title}', then summarise its key "
        "points and decisions. Cite the passages you used.",
    ),
    "explain_topic": (
        "Explain a topic using only the workspace's documents",
        "topic",
        "What to explain",
        "Use the search_documents and graph_search tools to find what this workspace says about "
        "'{topic}', then explain it. Say which parts the documents do not cover.",
    ),
}


def list_prompts() -> list[dict[str, Any]]:
    return [
        {
            "name": name,
            "description": description,
            "arguments": [{"name": argument, "description": about, "required": True}],
        }
        for name, (description, argument, about, _) in PROMPTS.items()
    ]


def render_prompt(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    """Raises ``KeyError`` with the argument's name when it is missing."""
    description, argument, _, template = PROMPTS[name]
    text = template.replace("{" + argument + "}", str(arguments[argument]))
    return {
        "description": description,
        "messages": [{"role": "user", "content": {"type": "text", "text": text}}],
    }


__all__ = ["PROMPTS", "list_prompts", "render_prompt"]
