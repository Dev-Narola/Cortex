"""What every document parser implements."""

import uuid
from abc import ABC, abstractmethod

from src.ingestion.domain.entities import ParsedDocument


class DocumentParser(ABC):
    @abstractmethod
    def parse(
        self, document_id: uuid.UUID, file_bytes: bytes, mime_type: str
    ) -> ParsedDocument:
        """Return the text and metadata of a file.

        Raises any exception if the file cannot be read; the worker then marks the
        document failed.
        """
        pass
