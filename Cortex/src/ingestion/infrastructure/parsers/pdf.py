import io
import uuid

from pypdf import PdfReader

from src.ingestion.domain.entities import ParsedDocument
from src.ingestion.infrastructure.parser import DocumentParser

_MAX_PAGES = 1000  # keeps one file inside the job time limit


class PDFParser(DocumentParser):
    def parse(self, document_id: uuid.UUID, file_bytes: bytes, mime_type: str) -> ParsedDocument:
        if mime_type != "application/pdf":
            raise ValueError(f"Unsupported MIME type for PDF parser: {mime_type}")

        reader = PdfReader(io.BytesIO(file_bytes))

        texts = []
        page_count = len(reader.pages)
        if page_count > _MAX_PAGES:
            raise ValueError(f"The PDF has {page_count} pages; the limit is {_MAX_PAGES}.")

        for page in reader.pages:
            text = page.extract_text()
            if text and text.strip():
                texts.append(text.strip())

        full_text = "\n\n".join(texts)

        metadata = {
            "page_count": page_count,
            "parser": "pdf"
        }

        return ParsedDocument(document_id=document_id, text=full_text, metadata=metadata)
