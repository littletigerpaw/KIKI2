"""The storage cleaner: unused uploads found by looking through every record (used ones and fresh ones kept), old
site versions (the 10 newest kept), abandoned carts; money records are never touched; owners and admins only."""

import io
import os
import time
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text

from app import storage
from tests.conftest import auth, owner_engine

OWNER = auth("owner@clean.com")


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (4, 4), (10, 200, 40)).save(buf, "PNG")
    return buf.getvalue()


def test_cleaner(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Clean Shop", "slug": "cleanshop", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    used = client.post(f"{url}/uploads", files={"file": ("a.png", _png(), "image/png")}, headers=OWNER).json()["url"]
    spare = client.post(f"{url}/uploads", files={"file": ("b.png", _png(), "image/png")}, headers=OWNER).json()["url"]
    fresh = client.post(f"{url}/uploads", files={"file": ("c.png", _png(), "image/png")}, headers=OWNER).json()["url"]
    site = client.get(f"{url}/sites", headers=OWNER).json()[0]
    client.put(f"{url}/sites/{site['id']}/design", json={"design": {**site["design"], "name": "With photo", "photo": used}}, headers=OWNER)
    # Two of the files are old (uploaded two days ago); the third was just uploaded
    old = time.time() - 2 * 86400
    for u in (used, spare):
        os.utime(storage.upload_root() / bid / u.rsplit("/", 1)[1], (old, old))
    # 12 published versions, all old; an old abandoned cart; a sale
    for i in range(12):
        client.post(f"{url}/sites/{site['id']}/publish", headers=OWNER)
    client.post(f"{url}/pos/sales", json={"custom": [{"name": "Tee", "price_cents": 2000}], "method": "cash", "cash_given_cents": 2000}, headers=OWNER)
    with owner_engine.begin() as c:
        c.execute(text("UPDATE site_versions SET created_at = :w WHERE business_id = :b"), {"w": datetime.now(UTC) - timedelta(days=400), "b": bid})
        c.execute(text("UPDATE orders SET created_at = :w WHERE business_id = :b"), {"w": datetime.now(UTC) - timedelta(days=4000), "b": bid})
        c.execute(text("INSERT INTO checkout_carts (id, business_id, email, items, total_cents, token, updated_at, recovered) VALUES (gen_random_uuid(), :b, 'x@y.com', '[]', 500, 'tok-clean-1', :w, false)"),
                  {"b": bid, "w": datetime.now(UTC) - timedelta(days=90)})

    o = client.get(f"{url}/storage", headers=OWNER).json()
    cats = {c["key"]: c for c in o["categories"]}
    assert o["files"]["count"] == 3 and cats["unused_files"]["count"] == 1  # the spare one; used and fresh are kept
    assert cats["site_versions"]["count"] == 2 and cats["carts"]["count"] == 1 and cats["site_versions"]["bytes"] > 0
    assert {k["label"]: k["count"] for k in o["kept"]}["Orders and in-store sales"] == 1

    assert client.post(f"{url}/storage/clean", json={"category": "unused_files"}, headers=OWNER).json()["removed"] == 1
    names = {n for n, _, _ in storage.list_files(bid)}
    assert used.rsplit("/", 1)[1] in names and fresh.rsplit("/", 1)[1] in names and spare.rsplit("/", 1)[1] not in names
    assert client.post(f"{url}/storage/clean", json={"category": "site_versions"}, headers=OWNER).json()["removed"] == 2
    assert len(client.get(f"{url}/sites/{site['id']}/versions", headers=OWNER).json()) == 10
    assert client.post(f"{url}/storage/clean", json={"category": "carts", "older_than_days": 30}, headers=OWNER).json()["removed"] == 1
    assert client.post(f"{url}/storage/clean", json={"category": "orders"}, headers=OWNER).status_code == 422  # money records: never
    assert client.post(f"{url}/storage/clean", json={"category": "carts", "older_than_days": 1}, headers=OWNER).status_code == 422
    with owner_engine.begin() as c:
        assert c.execute(text("SELECT count(*) FROM orders WHERE business_id = :b"), {"b": bid}).scalar() == 1
    assert client.post(f"{url}/storage/clear-cache", headers=OWNER).json()["cleared"] >= 1

    client.post(f"{url}/members", json={"email": "staff@clean.com", "role": "staff"}, headers=OWNER)
    assert client.get(f"{url}/storage", headers=auth("staff@clean.com")).status_code == 403
    assert client.post(f"{url}/storage/clean", json={"category": "carts"}, headers=auth("staff@clean.com")).status_code == 403


def test_media_library(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Media Shop", "slug": "mediashop", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    a = client.post(f"{url}/uploads", files={"file": ("a.png", _png(), "image/png")}, headers=OWNER).json()["url"]
    b = client.post(f"{url}/uploads", files={"file": ("b.png", _png(), "image/png")}, headers=OWNER).json()["url"]
    site = client.get(f"{url}/sites", headers=OWNER).json()[0]
    client.put(f"{url}/sites/{site['id']}/design", json={"design": {**site["design"], "photo": a}}, headers=OWNER)
    media = client.get(f"{url}/uploads", headers=OWNER).json()
    assert {(m["url"], m["used"], m["kind"]) for m in media} == {(a, True, "image"), (b, False, "image")}
    assert client.delete(f"{url}/uploads/{a.rsplit('/', 1)[1]}", headers=OWNER).status_code == 409  # still used
    assert client.delete(f"{url}/uploads/{b.rsplit('/', 1)[1]}", headers=OWNER).status_code == 204
    for bad in ("..%2F..%2Fetc%2Fpasswd", "notes.txt", "x" * 32 + ".exe"):
        assert client.delete(f"{url}/uploads/{bad}", headers=OWNER).status_code == 404
    assert [m["url"] for m in client.get(f"{url}/uploads", headers=OWNER).json()] == [a]
    client.post(f"{url}/members", json={"email": "staff@media.com", "role": "staff"}, headers=OWNER)
    assert client.get(f"{url}/uploads", headers=auth("staff@media.com")).status_code == 403
