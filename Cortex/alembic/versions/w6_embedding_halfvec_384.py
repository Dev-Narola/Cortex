"""Embedding column -> halfvec(384) for the local model (ADR-0034).

NVIDIA's embedding models are down or closed, so the server now runs
Snowflake/snowflake-arctic-embed-s itself. Vectors of two models cannot be
compared: the old ones are cleared, and ``scripts/reembed.py`` makes new ones.
Old chunks can be longer than this model reads, so it is better to process those
documents again. Older code cannot use this column: after a rollback, downgrade.

Revision ID: w6_embedding_halfvec_384
Revises: w5_run_text_and_indexes
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "w6_embedding_halfvec_384"
down_revision: str | Sequence[str] | None = "w5_run_text_and_indexes"
branch_labels = None
depends_on = None


def _resize(width: int) -> None:
    op.execute("DROP INDEX IF EXISTS ix_document_chunks_embedding")
    op.execute(
        f"ALTER TABLE document_chunks ALTER COLUMN embedding TYPE halfvec({width}) USING NULL"
    )
    op.execute("UPDATE document_chunks SET embedding_model = NULL, embedding_version = NULL")
    op.execute(
        "UPDATE documents SET status = 'embedding' "
        "WHERE status = 'indexed' AND id IN (SELECT DISTINCT document_id FROM document_chunks)"
    )
    op.execute(
        "CREATE INDEX ix_document_chunks_embedding ON document_chunks "
        "USING hnsw (embedding halfvec_cosine_ops) WITH (m = 16, ef_construction = 64)"
    )


def upgrade() -> None:
    _resize(384)


def downgrade() -> None:
    _resize(2048)
