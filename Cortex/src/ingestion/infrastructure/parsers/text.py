import codecs
import uuid

from src.ingestion.domain.entities import ParsedDocument
from src.ingestion.infrastructure.parser import DocumentParser


def _decode(data: bytes) -> str:
    if data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):  # Notepad's "Unicode"
        return data.decode("utf-16", errors="replace")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("latin-1")


class TextParser(DocumentParser):
    mime_type = "text/plain"
    name = "text"

    def parse(self, document_id: uuid.UUID, file_bytes: bytes, mime_type: str) -> ParsedDocument:
        if mime_type != self.mime_type:
            raise ValueError(f"Unsupported MIME type for {self.name} parser: {mime_type}")
        text = _decode(file_bytes).replace("\r\n", "\n").replace("\r", "\n")
        return ParsedDocument(document_id=document_id, text=text, metadata={"parser": self.name})
