"""Exceptions of the agents module. ``code`` is the HTTP status."""

from __future__ import annotations

from src.shared.exceptions import BaseAppException


class AgentNotFound(BaseAppException):
    """The tenant has no such agent.

    Also raised for an agent of another tenant, so nobody learns that it exists.
    """

    def __init__(
        self,
        message: str = "agent not found",
        code: int = 404,
        data: dict | None = None,
    ) -> None:
        super().__init__(message, code, False, data=data)


class AgentInactive(BaseAppException):
    """The agent is inactive or archived, so it cannot run."""

    def __init__(
        self,
        message: str = "agent is not active and cannot be executed",
        code: int = 409,
        data: dict | None = None,
    ) -> None:
        super().__init__(message, code, False, data=data)


class InvalidAgentConfiguration(BaseAppException):
    """A setting is out of range; ``data`` names the field and the rule."""

    def __init__(
        self,
        message: str = "invalid agent configuration",
        code: int = 400,
        data: dict | None = None,
    ) -> None:
        super().__init__(message, code, False, data=data)


class AgentRunNotFound(BaseAppException):
    """The tenant has no such run, or it belongs to another tenant."""

    def __init__(
        self,
        message: str = "agent run not found",
        code: int = 404,
        data: dict | None = None,
    ) -> None:
        super().__init__(message, code, False, data=data)


class AgentExecutionFailed(BaseAppException):
    """A run could not go on, for example because the model gave no answer.

    The executor saves it on the run, so it does not reach the API caller.
    """

    def __init__(
        self,
        message: str = "agent execution failed",
        code: int = 500,
        data: dict | None = None,
    ) -> None:
        super().__init__(message, code, False, data=data)


__all__ = [
    "AgentExecutionFailed",
    "AgentInactive",
    "AgentNotFound",
    "AgentRunNotFound",
    "InvalidAgentConfiguration",
]
