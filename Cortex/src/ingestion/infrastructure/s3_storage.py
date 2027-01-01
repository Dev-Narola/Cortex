"""``ObjectStorage`` on S3 or a compatible service, such as MinIO."""

from __future__ import annotations

from functools import lru_cache
from typing import BinaryIO

import boto3
from botocore.exceptions import ClientError

from src.core.config import settings
from src.ingestion.infrastructure.storage import (
    LocalStorage,
    ObjectNotFoundError,
    ObjectStorage,
)
from src.shared.exceptions import BaseAppException


class S3Storage(ObjectStorage):
    def __init__(
        self,
        bucket: str,
        endpoint_url: str | None = None,
        region_name: str | None = None,
        aws_access_key_id: str | None = None,
        aws_secret_access_key: str | None = None,
    ) -> None:
        if not bucket:
            raise ValueError("bucket name must be provided")

        self.bucket = bucket

        client_kwargs = {}
        if endpoint_url:
            client_kwargs["endpoint_url"] = endpoint_url
        if region_name:
            client_kwargs["region_name"] = region_name
        if aws_access_key_id:
            client_kwargs["aws_access_key_id"] = aws_access_key_id
        if aws_secret_access_key:
            client_kwargs["aws_secret_access_key"] = aws_secret_access_key

        self.client = boto3.client("s3", **client_kwargs)

    def upload(
        self,
        *,
        uri: str,
        data: bytes | BinaryIO,
        content_type: str | None = None,
    ) -> str:
        if not isinstance(uri, str) or not uri:
            raise ValueError("uri must be a non-empty string")

        extra_args = {}
        if content_type:
            extra_args["ContentType"] = content_type

        if isinstance(data, bytes):
            self.client.put_object(
                Bucket=self.bucket,
                Key=uri,
                Body=data,
                **extra_args,
            )
        else:
            self.client.upload_fileobj(
                data,
                self.bucket,
                uri,
                ExtraArgs=extra_args if extra_args else None,
            )

        return f"s3://{self.bucket}/{uri}"

    def _resolve_key(self, uri: str) -> str:
        """Return the key of an ``s3://bucket/key`` URI. A bare key stays as it is."""
        if uri.startswith("s3://"):
            parts = uri.split("/", 3)
            if len(parts) >= 4:
                return parts[3]
        return uri

    def delete(self, uri: str) -> bool:
        key = self._resolve_key(uri)
        if not self.exists(key):
            return False

        self.client.delete_object(Bucket=self.bucket, Key=key)
        return True

    def exists(self, uri: str) -> bool:
        key = self._resolve_key(uri)
        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
            return True
        except ClientError as e:
            error_code = e.response.get("Error", {}).get("Code", "")
            if error_code == "404":
                return False
            raise

    def download(self, uri: str) -> bytes:
        key = self._resolve_key(uri)
        try:
            response = self.client.get_object(Bucket=self.bucket, Key=key)
            body: bytes = response["Body"].read()
            return body
        except ClientError as e:
            error_code = e.response.get("Error", {}).get("Code", "")
            if error_code == "NoSuchKey":
                raise ObjectNotFoundError(uri=uri) from e
            raise


@lru_cache(maxsize=1)
def get_s3_storage() -> ObjectStorage:
    """The document store of the API and the worker: S3 whenever a bucket is set
    (static keys or the instance role).

    The in-memory store lives in one process, so the worker can never read what
    the API put there: tests and a look at the UI only, never production.
    """
    if settings.S3_BUCKET:
        return S3Storage(
            bucket=settings.S3_BUCKET,
            endpoint_url=settings.S3_ENDPOINT,
            region_name=settings.S3_REGION,
            aws_access_key_id=settings.S3_ACCESS_KEY,
            aws_secret_access_key=settings.S3_SECRET_KEY,
        )
    if settings.ENVIRONMENT.lower() == "production":
        raise BaseAppException("Document storage is not configured.", 503)
    return LocalStorage()
