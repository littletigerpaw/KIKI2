"""Where uploaded photos are kept.

- "local" (development): files in `upload_dir`, served by the API at /uploads/...
- "s3" (production): any S3-compatible cloud storage. Cloudflare R2 is recommended (cheap, and no
  fee when visitors view photos); Amazon S3 and Backblaze B2 work the same way. Files are public
  and cached for a year (names are random and never reused), served from `s3_public_url`
  (e.g. the bucket's public address or https://media.yourkikidomain).

Files are stored as businesses/<business id>/<random name>.<ext>.
"""

import uuid
from functools import lru_cache
from pathlib import Path

from app.config import get_settings


def upload_root() -> Path:
    return Path(get_settings().upload_dir).resolve()


@lru_cache
def _bucket_client():  # type: ignore[no-untyped-def]
    import boto3

    s = get_settings()
    return boto3.client(
        "s3", endpoint_url=s.s3_endpoint_url or None, region_name=s.s3_region,
        aws_access_key_id=s.s3_access_key_id, aws_secret_access_key=s.s3_secret_access_key,
    )


def save(business_id: uuid.UUID, data: bytes, ext: str, content_type: str) -> str:
    """Stores the file and returns the public URL it's served at."""
    s = get_settings()
    name = f"{uuid.uuid4().hex}.{ext}"
    if s.storage_mode == "s3":
        key = f"businesses/{business_id}/{name}"
        _bucket_client().put_object(
            Bucket=s.s3_bucket, Key=key, Body=data, ContentType=content_type,
            CacheControl="public, max-age=31536000, immutable",
        )
        return f"{s.s3_public_url.rstrip('/')}/{key}"
    folder = upload_root() / str(business_id)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_bytes(data)
    return f"{s.public_api_url}/uploads/{business_id}/{name}"
