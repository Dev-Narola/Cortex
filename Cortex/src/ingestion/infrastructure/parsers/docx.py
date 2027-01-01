import io
import uuid
import zipfile

import docx
from docx.table import Table

from src.ingestion.domain.entities import ParsedDocument
from src.ingestion.infrastructure.parser import DocumentParser

# A .docx is a zip and python-docx unpacks it into memory: a 10 MB upload can
# hold gigabytes.
_MAX_UNPACKED_BYTES = 50 * 1024 * 1024


class DocxParser(DocumentParser):
    def parse(self, document_id: uuid.UUID, file_bytes: bytes, mime_type: str) -> ParsedDocument:
        if mime_type != "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
            raise ValueError(f"Unsupported MIME type for DOCX parser: {mime_type}")

        with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
            if sum(member.file_size for member in archive.infolist()) > _MAX_UNPACKED_BYTES:
                raise ValueError("The document is too large when unpacked.")
        doc = docx.Document(io.BytesIO(file_bytes))

        texts = []
        for block in doc.iter_inner_content():
            if isinstance(block, Table):
                for row in block.rows:
                    cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                    if cells:
                        texts.append(" | ".join(cells))
            elif text := block.text.strip():
                style_name = (block.style.name if block.style else None) or ""
                if "Heading" in style_name:
                    # Markdown headings, because the chunker splits on them.
                    level = style_name.replace("Heading", "").strip()
                    text = f"{'#' * int(level) if level.isdigit() else '#'} {text}"
                texts.append(text)

        full_text = "\n\n".join(texts)
        metadata = {
            "parser": "docx"
        }

        return ParsedDocument(document_id=document_id, text=full_text, metadata=metadata)
