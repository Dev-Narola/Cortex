"""Storage for the document files.

The application uses ``ObjectStorage``. ``S3Storage`` implements it for real use and
``LocalStorage`` for tests.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections import defaultdict
from typing import BinaryIO

from src.shared.exceptions import NotFoundException


class ObjectNotFoundError(NotFoundException):
    """The object does not exist (404)."""

    def __init__(
        self,
        message: str = "Object not found in storage.",
        *,
        uri: str | None = None,
    ) -> None:
        data: dict | None = {"uri": uri} if uri is not None else None
        super().__init__(message=message, code=404, data=data)


class ObjectStorage(ABC):
    """Stores and reads files by URI.

    Every method blocks, so async code calls it in a thread. Implementations must
    be safe to share between threads.
    """

    @abstractmethod
    def upload(
        self,
        *,
        uri: str,
        data: bytes | BinaryIO,
        content_type: str | None = None,
    ) -> str:
        """Store an object and return its ``s3://`` URI. An old one is overwritten."""
        raise NotImplementedError

    @abstractmethod
    def delete(self, uri: str) -> bool:
        """Return False if there was no such object. That is not an error."""
        raise NotImplementedError

    @abstractmethod
    def exists(self, uri: str) -> bool:
        raise NotImplementedError

    @abstractmethod
    def download(self, uri: str) -> bytes:
        """Raises ``ObjectNotFoundError`` if there is no such object."""
        raise NotImplementedError


class LocalStorage(ObjectStorage):
    """Keeps the files in memory, for tests and for work without a bucket.

    A restart loses them, and another process, such as the worker, cannot see them.
    """

    def __init__(self) -> None:
        self._objects: dict[str, bytes] = {}
        self._content_types: dict[str, str | None] = {}
        self._upload_count: dict[str, int] = defaultdict(int)

    def upload(
        self,
        *,
        uri: str,
        data: bytes | BinaryIO,
        content_type: str | None = None,
    ) -> str:
        if not isinstance(uri, str) or not uri:
            raise ValueError("uri must be a non-empty string")
        # Like S3Storage: a bare object key comes back as a canonical s3:// URI.
        if not uri.startswith("s3://"):
            uri = f"s3://local/{uri}"
        payload = self._read_payload(data)
        self._objects[uri] = payload
        self._content_types[uri] = content_type
        self._upload_count[uri] += 1
        return uri

    def delete(self, uri: str) -> bool:
        existed = uri in self._objects
        self._objects.pop(uri, None)
        self._content_types.pop(uri, None)
        self._upload_count.pop(uri, None)
        return existed

    def exists(self, uri: str) -> bool:
        return uri in self._objects

    def download(self, uri: str) -> bytes:
        try:
            return self._objects[uri]
        except KeyError as exc:
            raise ObjectNotFoundError(
                message=f"No object stored at {uri!r}.",
                uri=uri,
            ) from exc

    def get_content_type(self, uri: str) -> str | None:
        return self._content_types.get(uri)

    def get_upload_count(self, uri: str) -> int:
        return self._upload_count.get(uri, 0)

    def size(self, uri: str) -> int:
        return len(self._objects.get(uri, b""))

    def clear(self) -> None:
        self._objects.clear()
        self._content_types.clear()
        self._upload_count.clear()

    @staticmethod
    def _read_payload(data: bytes | BinaryIO) -> bytes:
        if isinstance(data, bytes):
            return data
        if hasattr(data, "read"):
            buf = data.read()
            if isinstance(buf, str):  # pragma: no cover - safety
                buf = buf.encode("utf-8")
            return bytes(buf)
        raise TypeError(
            f"data must be bytes or a binary file-like object, got {type(data).__name__}"
        )


__all__ = ["LocalStorage", "ObjectNotFoundError", "ObjectStorage"]
