import logging
import uuid

from src.core.config import settings
from src.embedding.domain.errors import PermanentEmbeddingError, TransientEmbeddingError
from src.embedding.domain.ports import EmbeddingProvider
from src.ingestion.infrastructure.chunk_repository import ChunkRepository
from src.observability.application.billable import BillableRecorder

logger = logging.getLogger(__name__)


class EmbedDocumentChunksService:
    """Fills in the missing vectors of a document's chunks, batch by batch."""

    def __init__(
        self,
        provider: EmbeddingProvider,
        chunk_repo: ChunkRepository,
        billable: BillableRecorder | None = None,
    ):
        self.provider = provider
        self.chunk_repo = chunk_repo
        self._billable = billable

    async def embed_document(self, document_id: uuid.UUID, tenant_id: uuid.UUID) -> int:
        """Return how many chunks were embedded.

        Each batch is committed, so a retry continues after the last one.
        """
        batch_size = settings.EMBEDDING_BATCH_SIZE
        # The model that made the vectors, which depends on the provider.
        model_name = getattr(self.provider, "model", settings.EMBEDDING_MODEL)
        version = "1"

        total_embedded = 0

        while True:
            chunks = self.chunk_repo.get_unembedded_chunks(
                document_id, tenant_id=tenant_id, limit=batch_size
            )

            if not chunks:
                break

            # A slow provider must not keep a pooled connection busy.
            self.chunk_repo.commit()
            texts = [chunk.content for chunk in chunks]

            try:
                vectors = await self.provider.embed_batch(texts)
            except (TransientEmbeddingError, PermanentEmbeddingError):
                raise
            except Exception as e:
                # Unknown errors are retried.
                logger.exception("Unexpected error calling embedding provider")
                raise TransientEmbeddingError(
                    f"Unexpected provider error: {e}", code=500
                ) from e

            if len(vectors) != len(chunks):
                raise PermanentEmbeddingError(
                    f"Provider returned {len(vectors)} vectors, expected {len(chunks)}",
                    code=400,
                )

            updates = []
            for chunk, vector in zip(chunks, vectors, strict=True):
                updates.append({
                    "id": chunk.id,
                    "embedding": vector,
                    "embedding_model": model_name,
                    "embedding_version": version,
                })

            self.chunk_repo.update_chunk_embeddings(
                document_id=document_id,
                tenant_id=tenant_id,
                updates=updates
            )

            self.chunk_repo.commit()
            total_embedded += len(updates)
            logger.info(f"Embedded batch of {len(updates)} chunks for document {document_id}")

            # Bill only the tokens that the provider reported.
            usage = getattr(self.provider, "last_usage", None)
            if self._billable is not None and usage is not None:
                self._billable.record_embedding(
                    tenant_id=tenant_id,
                    model=model_name,
                    input_tokens=int(getattr(usage, "prompt_tokens", 0) or 0),
                    vectors_produced=len(vectors),
                    provider=getattr(self.provider, "provider", "unknown"),
                    resource_id=str(document_id),
                )
        return total_embedded
