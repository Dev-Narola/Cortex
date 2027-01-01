"""The agent: a tenant's definition of what to run.

One execution of it is an ``AgentRun``, in ``src.execution``. ``create``
validates input; ``from_persistence`` trusts the stored row.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from enum import Enum
from typing import Any, Self

from src.agents.domain.exceptions import AgentInactive
from src.agents.domain.value_objects import AgentConfiguration


class AgentStatus(str, Enum):
    """Life of an agent: active and inactive can alternate, archived is final."""

    ACTIVE = "active"
    INACTIVE = "inactive"
    ARCHIVED = "archived"

    @property
    def is_runnable(self) -> bool:
        """Only an active agent can run."""
        return self is AgentStatus.ACTIVE

    @property
    def is_terminal(self) -> bool:
        """True when no other status can follow."""
        return self is AgentStatus.ARCHIVED


@dataclass(frozen=True, slots=True)
class Agent:
    """What the executor needs to run: a prompt, a model and the loop's settings.

    Instances never change; each update returns a copy.
    """

    id: uuid.UUID
    tenant_id: uuid.UUID

    # Unique per tenant.
    name: str
    description: str
    system_prompt: str
    # The provider's model name.
    model: str

    status: AgentStatus
    configuration: AgentConfiguration

    created_at: datetime
    updated_at: datetime

    @classmethod
    def create(
        cls,
        *,
        tenant_id: uuid.UUID,
        name: str,
        system_prompt: str,
        model: str,
        description: str = "",
        configuration: AgentConfiguration | None = None,
        status: AgentStatus = AgentStatus.ACTIVE,
        now: datetime | None = None,
    ) -> Self:
        """Validate and create an agent; bad input raises ``ValidationException``."""
        from src.shared.exceptions import ValidationException

        if not isinstance(name, str) or not name.strip():
            raise ValidationException(
                message="agent name is required",
                code=400,
                data={"field": "name"},
            )
        if len(name.strip()) > 255:
            raise ValidationException(
                message="agent name is too long (max 255 characters)",
                code=400,
                data={"field": "name", "constraint": "len(name.strip()) <= 255"},
            )

        if not isinstance(system_prompt, str) or not system_prompt.strip():
            raise ValidationException(
                message="agent system_prompt is required",
                code=400,
                data={"field": "system_prompt"},
            )

        if not isinstance(model, str) or not model.strip():
            raise ValidationException(
                message="agent model is required",
                code=400,
                data={"field": "model"},
            )

        if not isinstance(tenant_id, uuid.UUID):
            raise ValidationException(
                message="agent must belong to a tenant",
                code=400,
                data={"field": "tenant_id"},
            )

        now = now or datetime.now(UTC)
        cfg = configuration or AgentConfiguration()
        return cls(
            id=uuid.uuid4(),
            tenant_id=tenant_id,
            name=name.strip(),
            description=(description or "").strip(),
            system_prompt=system_prompt,
            model=model.strip(),
            status=status,
            configuration=cfg,
            created_at=now,
            updated_at=now,
        )

    @classmethod
    def from_persistence(
        cls,
        *,
        id: uuid.UUID,
        tenant_id: uuid.UUID,
        name: str,
        description: str,
        system_prompt: str,
        model: str,
        status: str | AgentStatus,
        configuration: dict[str, Any] | AgentConfiguration,
        created_at: datetime,
        updated_at: datetime,
    ) -> Self:
        """Rebuild an agent from its stored row, without validation."""
        if isinstance(status, str):
            status = AgentStatus(status)
        if isinstance(configuration, dict):
            configuration = AgentConfiguration.from_dict(configuration)
        return cls(
            id=id,
            tenant_id=tenant_id,
            name=name,
            description=description,
            system_prompt=system_prompt,
            model=model,
            status=status,
            configuration=configuration,
            created_at=created_at,
            updated_at=updated_at,
        )

    def ensure_runnable(self) -> None:
        """Raise ``AgentInactive`` (409) unless the agent is active."""
        if not self.status.is_runnable:
            raise AgentInactive(
                message="agent is not active and cannot be executed",
                code=409,
                data={
                    "agent_id": str(self.id),
                    "status": self.status.value,
                },
            )

    def with_changes(
        self,
        *,
        name: str | None = None,
        description: str | None = None,
        system_prompt: str | None = None,
        model: str | None = None,
        configuration: AgentConfiguration | None = None,
        now: datetime | None = None,
    ) -> Self:
        """Return a copy with the given fields changed; ``None`` means no change."""
        from src.shared.exceptions import ValidationException

        if name is not None and not name.strip():
            raise ValidationException(
                message="agent name cannot be empty",
                code=400,
                data={"field": "name"},
            )
        if system_prompt is not None and not system_prompt.strip():
            raise ValidationException(
                message="agent system_prompt cannot be empty",
                code=400,
                data={"field": "system_prompt"},
            )
        if model is not None and not model.strip():
            raise ValidationException(
                message="agent model cannot be empty",
                code=400,
                data={"field": "model"},
            )

        return self._with(
            name=name.strip() if name is not None else self.name,
            description=description.strip() if description is not None else self.description,
            system_prompt=system_prompt if system_prompt is not None else self.system_prompt,
            model=model.strip() if model is not None else self.model,
            configuration=configuration if configuration is not None else self.configuration,
            updated_at=now or datetime.now(UTC),
        )

    def _with(self, **changes: Any) -> Self:
        return replace(self, **changes)


__all__ = ["Agent", "AgentStatus"]
