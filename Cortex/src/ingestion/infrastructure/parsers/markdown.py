from src.ingestion.infrastructure.parsers.text import TextParser


class MarkdownParser(TextParser):
    """The text is kept as it is: the chunker reads the headings."""

    mime_type = "text/markdown"
    name = "markdown"
