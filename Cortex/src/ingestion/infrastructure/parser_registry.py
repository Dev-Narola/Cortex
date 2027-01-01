from src.ingestion.infrastructure.parser import DocumentParser
from src.ingestion.infrastructure.parsers.docx import DocxParser
from src.ingestion.infrastructure.parsers.markdown import MarkdownParser
from src.ingestion.infrastructure.parsers.pdf import PDFParser
from src.ingestion.infrastructure.parsers.text import TextParser


class ParserRegistry:
    def __init__(self):
        self._parsers: dict[str, DocumentParser] = {
            "application/pdf": PDFParser(),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document": DocxParser(),
            "text/plain": TextParser(),
            "text/markdown": MarkdownParser(),
        }

    def get(self, mime_type: str) -> DocumentParser:
        parser = self._parsers.get(mime_type)
        if not parser:
            raise ValueError(f"No parser registered for MIME type: {mime_type}")
        return parser


parser_registry = ParserRegistry()
