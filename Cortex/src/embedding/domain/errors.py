from src.shared.exceptions import BaseAppException


class EmbeddingError(BaseAppException):
    pass


class TransientEmbeddingError(EmbeddingError):
    """A retry may help: a rate limit, a timeout or a server error."""
    pass


class PermanentEmbeddingError(EmbeddingError):
    """A retry cannot help: a bad key, a retired model or a wrong vector size."""
    pass
