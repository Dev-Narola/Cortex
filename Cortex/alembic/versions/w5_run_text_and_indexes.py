"""Chat columns that no migration made, longer texts, and index corrections.

* ``conversation_messages`` lacked three columns that the code reads and writes, so a
  chat failed on every database built by migrations alone. Databases where somebody
  added them by hand exist, hence IF NOT EXISTS.
* ``conversations.summary`` was varchar(1024), but a summary can be 2048 long.
* ``agent_runs.input`` / ``output`` were varchar(16384), so a long answer made
  saving the run fail.
* ``kg_relations`` had no index for "edges that point at X" nor for the
  ON DELETE SET NULL of a chunk, so both scanned the table.
  ``ix_kg_relations_source_target`` repeated the start of ``uq_kg_relations_edge``.
* ``users.email`` alone is now looked up by a sign-in that names no workspace.
* ``ix_document_chunks_document_index`` repeated ``uq_document_chunks_document_index``.
* The name of an archived agent stayed taken; now only live agents need unique names.

Revision ID: w5_run_text_and_indexes
Revises: w4_audit_log_append_only
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "w5_run_text_and_indexes"
down_revision: str | Sequence[str] | None = "w4_audit_log_append_only"
branch_labels = None
depends_on = None


# NOT VALID: applies to new rows, and old rows cannot make the migration fail.
_CHAT_SCHEMA = """
ALTER TABLE conversation_messages
    ADD COLUMN IF NOT EXISTS retrieved_chunk_ids jsonb NOT NULL DEFAULT '[]',
    ADD COLUMN IF NOT EXISTS model_name varchar(64),
    ADD COLUMN IF NOT EXISTS cost_usd double precision;
ALTER TABLE conversations ALTER COLUMN summary TYPE varchar(2048);
CREATE INDEX IF NOT EXISTS ix_messages_tenant ON conversation_messages (tenant_id);
CREATE INDEX IF NOT EXISTS ix_conversations_tenant_user ON conversations (tenant_id, user_id);
ALTER TABLE conversation_messages DROP CONSTRAINT IF EXISTS ck_messages_role;
ALTER TABLE conversation_messages ADD CONSTRAINT ck_messages_role
    CHECK (role IN ('user', 'assistant', 'system')) NOT VALID;
ALTER TABLE conversation_messages DROP CONSTRAINT IF EXISTS ck_messages_token_count_positive;
ALTER TABLE conversation_messages ADD CONSTRAINT ck_messages_token_count_positive
    CHECK (token_count >= 0) NOT VALID;
ALTER TABLE conversations DROP CONSTRAINT IF EXISTS conversations_user_id_fkey;
ALTER TABLE conversations ADD CONSTRAINT conversations_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE NOT VALID
"""


def upgrade() -> None:
    for statement in _CHAT_SCHEMA.split(";"):
        op.execute(statement)
    for column in ("input", "output"):
        op.alter_column("agent_runs", column, type_=sa.Text(), existing_nullable=False)
    op.create_index("ix_kg_relations_target_entity_id", "kg_relations", ["target_entity_id"])
    op.create_index("ix_kg_relations_source_chunk_id", "kg_relations", ["source_chunk_id"])
    op.drop_index("ix_kg_relations_source_target", table_name="kg_relations")
    op.create_index("ix_users_email", "users", ["email"])
    op.drop_index("ix_document_chunks_document_index", table_name="document_chunks")
    op.drop_constraint("uq_agents_tenant_id_name", "agents", type_="unique")
    op.create_index(
        "uq_agents_tenant_id_name",
        "agents",
        ["tenant_id", "name"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )


def downgrade() -> None:
    # The chat columns stay: the older code uses them too, and they hold saved sources.
    # Fails when an archived agent's name was used again: rename one of the two first.
    op.drop_index("uq_agents_tenant_id_name", table_name="agents")
    op.create_unique_constraint("uq_agents_tenant_id_name", "agents", ["tenant_id", "name"])
    op.create_index(
        "ix_document_chunks_document_index", "document_chunks", ["document_id", "chunk_index"]
    )
    op.drop_index("ix_users_email", table_name="users")
    op.create_index(
        "ix_kg_relations_source_target", "kg_relations", ["source_entity_id", "target_entity_id"]
    )
    op.drop_index("ix_kg_relations_source_chunk_id", table_name="kg_relations")
    op.drop_index("ix_kg_relations_target_entity_id", table_name="kg_relations")
    for column in ("input", "output"):
        op.alter_column(
            "agent_runs",
            column,
            type_=sa.String(16_384),
            existing_nullable=False,
            postgresql_using=f"left({column}, 16384)",
        )
