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


# ---------- Listing and removing a business's photos and files (the storage cleaner, app/cleanup.py) ----------

def url_for(business_id: uuid.UUID, name: str) -> str:
    """The public address an uploaded file is served at."""
    s = get_settings()
    if s.storage_mode == "s3":
        return f"{s.s3_public_url.rstrip('/')}/businesses/{business_id}/{name}"
    return f"{s.public_api_url}/uploads/{business_id}/{name}"


def list_files(business_id: uuid.UUID) -> list[tuple[str, int, float]]:
    """Every file the business uploaded: (name, bytes, modified time as a UNIX timestamp)."""
    s = get_settings()
    out: list[tuple[str, int, float]] = []
    if s.storage_mode == "s3":
        prefix = f"businesses/{business_id}/"
        for page in _bucket_client().get_paginator("list_objects_v2").paginate(Bucket=s.s3_bucket, Prefix=prefix):
            for o in page.get("Contents", []):
                out.append((o["Key"][len(prefix):], int(o["Size"]), o["LastModified"].timestamp()))
        return out
    folder = upload_root() / str(business_id)
    if folder.is_dir():
        for f in folder.iterdir():
            if f.is_file():
                st = f.stat()
                out.append((f.name, st.st_size, st.st_mtime))
    return out


def delete_files(business_id: uuid.UUID, names: list[str]) -> int:
    """Removes these uploaded files (plain names only; nothing outside the business's own folder)."""
    s = get_settings()
    safe = [n for n in names if n and "/" not in n and "\\" not in n and not n.startswith(".")]
    if not safe:
        return 0
    if s.storage_mode == "s3":
        for i in range(0, len(safe), 1000):
            _bucket_client().delete_objects(Bucket=s.s3_bucket, Delete={"Objects": [{"Key": f"businesses/{business_id}/{n}"} for n in safe[i:i + 1000]], "Quiet": True})
        return len(safe)
    folder = upload_root() / str(business_id)
    done = 0
    for n in safe:
        f = folder / n
        if f.is_file() and f.resolve().parent == folder.resolve():
            f.unlink()
            done += 1
    return done


# ---------- Bookkeeping records (private; downloaded only through the API) ----------

def _records_root() -> Path:
    return Path(get_settings().records_dir).resolve()


def save_record(business_id: uuid.UUID, name: str, data: bytes) -> str:
    """Stores a records file privately; returns its key (not a public address)."""
    s = get_settings()
    key = f"{business_id}/{uuid.uuid4().hex[:12]}-{name}"
    if s.storage_mode == "s3":
        _bucket_client().put_object(Bucket=s.s3_records_bucket or s.s3_bucket, Key=f"records/{key}", Body=data, ContentType="application/zip")
        return key
    path = _records_root() / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return key


def read_record(key: str) -> bytes:
    s = get_settings()
    if s.storage_mode == "s3":
        return _bucket_client().get_object(Bucket=s.s3_records_bucket or s.s3_bucket, Key=f"records/{key}")["Body"].read()
    path = (_records_root() / key).resolve()
    if _records_root() not in path.parents:
        raise FileNotFoundError(key)
    return path.read_bytes()


def delete_record(key: str) -> None:
    s = get_settings()
    if s.storage_mode == "s3":
        _bucket_client().delete_object(Bucket=s.s3_records_bucket or s.s3_bucket, Key=f"records/{key}")
        return
    path = (_records_root() / key).resolve()
    if _records_root() in path.parents and path.is_file():
        path.unlink()


def records_size(business_id: uuid.UUID) -> int:
    """Bytes of the business's records files (shown, but not counted against their storage)."""
    s = get_settings()
    if s.storage_mode == "s3":
        total = 0
        for page in _bucket_client().get_paginator("list_objects_v2").paginate(Bucket=s.s3_records_bucket or s.s3_bucket, Prefix=f"records/{business_id}/"):
            total += sum(int(o["Size"]) for o in page.get("Contents", []))
        return total
    folder = _records_root() / str(business_id)
    return sum(f.stat().st_size for f in folder.iterdir() if f.is_file()) if folder.is_dir() else 0
