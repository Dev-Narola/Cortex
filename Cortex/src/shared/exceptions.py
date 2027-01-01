class BaseAppException(Exception):
    """Base of all application errors. ``code`` is the HTTP status of the response."""

    def __init__(
        self,
        message: str,
        code: int,
        success: bool = False,
        data: dict | None = None,
    ):
        self.message = message
        self.code = code
        self.success = success
        self.data = data

        super().__init__(message)


class ValidationException(BaseAppException):
    def __init__(
        self,
        message: str = "validation failed",
        code: int = 400,
        data: dict | None = None,
    ):
        super().__init__(message, code, False, data=data)


class UnauthorizedException(BaseAppException):
    def __init__(self, message: str = "unauthorized", code: int = 401, data: dict | None = None):
        super().__init__(message, code, False, data=data)


class ForbiddenException(BaseAppException):
    """The caller is known, but may not do this. An unknown caller gets
    ``UnauthorizedException``."""

    def __init__(self, message: str = "forbidden", code: int = 403, data: dict | None = None):
        super().__init__(message, code, False, data=data)


class NotFoundException(BaseAppException):
    def __init__(self, message: str = "not found", code: int = 404, data: dict | None = None):
        super().__init__(message, code, False, data=data)


class ConflictException(BaseAppException):
    def __init__(self, message: str = "conflict", code: int = 409, data: dict | None = None):
        super().__init__(message, code, False, data=data)
