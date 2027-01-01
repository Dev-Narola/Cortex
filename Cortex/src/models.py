"""Imports every table so ``Base.metadata`` is complete (Alembic, tests)."""

import src.agents.infrastructure.models  # noqa: F401
import src.billing.infrastructure.models  # noqa: F401
import src.conversation.infrastructure.models  # noqa: F401
import src.execution.infrastructure.models  # noqa: F401
import src.identity.infrastructure.models  # noqa: F401
import src.ingestion.infrastructure.models  # noqa: F401
import src.knowledge_graph.infrastructure.models  # noqa: F401
import src.limits.infrastructure.models  # noqa: F401
import src.observability.infrastructure.models  # noqa: F401
