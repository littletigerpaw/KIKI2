"""Product options (size, color) with stock per combination, and photo uploads."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from tests.conftest import auth

OWNER = auth("maya@boutique.com")
STAFF = auth("sam@boutique.com")
OTHER = auth("leo@luna.com")
HOST = {"host": "mayas.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}


def _png(size: tuple[int, int] = (4, 4)) -> bytes:
    import io

    from PIL import Image

    out = io.BytesIO()
    Image.new("RGB", size, (200, 30, 90)).save(out, "PNG")
    return out.getvalue()


PNG = _png()


@pytest.fixture
def store(client: TestClient) -> str:
    bid = client.post("/businesses", json={"name": "Mayas", "slug": "mayas", "industry": "retail"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "sam@boutique.com", "role": "staff"}, headers=OWNER)
    return bid


DRESS = {
    "name": "Dress",
    "price_cents": 5000,
    "options": [{"name": "Size", "values": ["S", "M", "L"]}, {"name": "Color", "values": ["Blue", "Red"]}],
    "variants": [
        {"values": ["S", "Blue"], "stock": 2},
        {"values": ["M", "Blue"], "stock": 0},
        {"values": ["L", "Red"], "stock": 5, "price_cents": 6000},
    ],
}


def create(client: TestClient, bid: str, body: dict) -> dict:
    res = client.post(f"/businesses/{bid}/products", json=body, headers=OWNER)
    assert res.status_code == 201, res.text
    return res.json()


def buy(client: TestClient, items: list):
    body = {"items": items, "email": "k@mail.com", "name": "K", "shipping_address": ADDRESS}
    return client.post("/shop/checkout", params=HOST, json=body)


def test_options_must_match_their_combinations(client: TestClient, store: str) -> None:
    url = f"/businesses/{store}/products"
    bad = [
        {**DRESS, "variants": []},  # options but nothing to sell
        {**DRESS, "variants": [{"values": ["XL", "Blue"]}]},  # not one of the sizes
        {**DRESS, "variants": [{"values": ["S"]}]},  # missing the color
        {**DRESS, "variants": [{"values": ["S", "Blue"]}, {"values": ["S", "Blue"]}]},  # twice
        {"name": "Hat", "price_cents": 1, "variants": [{"values": ["S"]}]},  # variants without options
        {**DRESS, "options": [{"name": "Size", "values": ["S", "s"]}]},  # same choice twice
    ]
    for body in bad:
        assert client.post(url, json=body, headers=OWNER).status_code == 422, body


def test_shoppers_see_prices_and_stock_per_combination(client: TestClient, store: str) -> None:
    dress = create(client, store, DRESS)
    assert [v["values"] for v in dress["variants"]] == [["S", "Blue"], ["M", "Blue"], ["L", "Red"]]
    client.post(f"/businesses/{store}/sales", json={"name": "Sale", "percent_off": 10}, headers=OWNER)

    shown = client.get(f"/shop/products/{dress['id']}", params=HOST).json()
    assert (shown["price_cents"], shown["sale_price_cents"], shown["price_varies"]) == (5000, 4500, True)
    by_values = {tuple(v["values"]): v for v in shown["variants"]}
    assert by_values[("L", "Red")]["sale_price_cents"] == 5400
    assert by_values[("M", "Blue")]["in_stock"] is False


def test_checkout_needs_a_combination_and_takes_its_stock(client: TestClient, store: str) -> None:
    dress = create(client, store, DRESS)
    ids = {tuple(v["values"]): v["id"] for v in dress["variants"]}

    assert buy(client, [{"product_id": dress["id"], "quantity": 1}]).status_code == 409  # no size/color chosen
    assert buy(client, [{"product_id": dress["id"], "variant_id": ids[("M", "Blue")], "quantity": 1}]).status_code == 409
    order = buy(client, [{"product_id": dress["id"], "variant_id": ids[("L", "Red")], "quantity": 2}]).json()
    assert order["total_cents"] == 12000
    assert (order["items"][0]["name"], order["items"][0]["variant_label"]) == ("Dress", "L / Red")

    stock = {tuple(v["values"]): v["stock"] for v in client.get(f"/businesses/{store}/products/{dress['id']}", headers=OWNER).json()["variants"]}
    assert stock[("L", "Red")] == 3
    client.patch(f"/businesses/{store}/orders/{order['id']}", json={"status": "cancelled"}, headers=OWNER)
    stock = {tuple(v["values"]): v["stock"] for v in client.get(f"/businesses/{store}/products/{dress['id']}", headers=OWNER).json()["variants"]}
    assert stock[("L", "Red")] == 5  # back in stock


def test_editing_keeps_combinations_that_stay(client: TestClient, store: str) -> None:
    dress = create(client, store, DRESS)
    kept = next(v["id"] for v in dress["variants"] if v["values"] == ["S", "Blue"])
    edit = {**DRESS, "variants": [{"values": ["S", "Blue"], "stock": 9}, {"values": ["S", "Red"], "stock": 1}]}
    updated = client.put(f"/businesses/{store}/products/{dress['id']}", json=edit, headers=OWNER).json()
    assert {tuple(v["values"]): v["id"] == kept for v in updated["variants"]} == {("S", "Blue"): True, ("S", "Red"): False}

    # A cart line pointing at a removed combination asks the shopper to choose again.
    gone = next(v["id"] for v in dress["variants"] if v["values"] == ["L", "Red"])
    q = client.post("/shop/quote", params=HOST, json={"items": [{"product_id": dress["id"], "variant_id": gone, "quantity": 1}]}).json()
    assert q["lines"] == [] and "choose options" in q["problems"][0]


def test_a_combination_from_another_product_is_refused(client: TestClient, store: str) -> None:
    dress = create(client, store, DRESS)
    shirt = create(client, store, {**DRESS, "name": "Shirt"})
    shirt_variant = shirt["variants"][0]["id"]
    assert buy(client, [{"product_id": dress["id"], "variant_id": shirt_variant, "quantity": 1}]).status_code == 409


def test_owner_uploads_photos_and_only_images_are_accepted(client: TestClient, store: str) -> None:
    url = f"/businesses/{store}/uploads"
    res = client.post(url, files={"file": ("dress.png", PNG, "image/png")}, headers=OWNER)
    assert res.status_code == 201
    photo = res.json()["url"]
    assert photo.endswith(".png") and f"/uploads/{store}/" in photo
    saved = Path(get_settings().upload_dir) / store / photo.rsplit("/", 1)[1]
    assert saved.read_bytes().startswith(b"\x89PNG")
    assert client.get(photo.replace(get_settings().public_api_url, "")).status_code == 200

    # A script renamed to .png, or an SVG, is refused; so is anyone outside the business.
    assert client.post(url, files={"file": ("x.png", b"<script>alert(1)</script>", "image/png")}, headers=OWNER).status_code == 415
    assert client.post(url, files={"file": ("x.svg", b"<svg onload=alert(1)>", "image/svg+xml")}, headers=OWNER).status_code == 415
    broken = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64  # looks like a PNG, isn't one
    assert client.post(url, files={"file": ("x.png", broken, "image/png")}, headers=OWNER).status_code == 415
    assert client.post(url, files={"file": ("d.png", PNG, "image/png")}, headers=STAFF).status_code == 201  # e.g. a profile photo
    assert client.post(url, files={"file": ("d.png", PNG, "image/png")}, headers=OTHER).status_code == 404

    product = create(client, store, {"name": "Hat", "price_cents": 100, "images": [photo, "https://img.example/2.jpg"]})
    assert client.get(f"/shop/products/{product['id']}", params=HOST).json()["image_url"] == photo


def test_photos_have_a_size_limit(client: TestClient, store: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "max_upload_bytes", 100)
    res = client.post(f"/businesses/{store}/uploads", files={"file": ("big.png", PNG + b"\x00" * 200, "image/png")}, headers=OWNER)
    assert res.status_code == 413


def test_photos_lose_their_location_and_huge_ones_shrink(client: TestClient, store: str) -> None:
    import io

    from PIL import Image

    img = Image.new("RGB", (3000, 1500), (10, 120, 200))
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"  # camera make
    exif[0x8825] = {1: "N", 2: (30.0, 16.0, 0.0), 3: "W", 4: (97.0, 44.0, 0.0)}  # GPS: Austin, TX
    raw = io.BytesIO()
    img.save(raw, "JPEG", exif=exif)
    assert Image.open(io.BytesIO(raw.getvalue())).getexif().get(0x8825)  # the original carries GPS

    photo = client.post(f"/businesses/{store}/uploads", files={"file": ("me.jpg", raw.getvalue(), "image/jpeg")}, headers=OWNER).json()["url"]
    saved = Image.open(Path(get_settings().upload_dir) / store / photo.rsplit("/", 1)[1])
    assert saved.size == (2000, 1000)  # shrunk, same shape
    assert not saved.getexif()  # no GPS, no camera details


def test_photos_go_to_cloud_storage(client: TestClient, store: str, monkeypatch: pytest.MonkeyPatch) -> None:
    from app import storage

    stored: list[dict] = []

    class Bucket:
        def put_object(self, **kw):  # noqa: ANN003, ANN201
            stored.append(kw)

    s = get_settings()
    for key, value in {"storage_mode": "s3", "s3_bucket": "kiki-media", "s3_public_url": "https://media.kiki.example/"}.items():
        monkeypatch.setattr(s, key, value)
    monkeypatch.setattr(storage, "_bucket_client", lambda: Bucket())
    photo = client.post(f"/businesses/{store}/uploads", files={"file": ("d.png", PNG, "image/png")}, headers=OWNER).json()["url"]
    put = stored[0]
    assert photo == f"https://media.kiki.example/{put['Key']}" and put["Key"].startswith(f"businesses/{store}/")
    assert (put["Bucket"], put["ContentType"]) == ("kiki-media", "image/png") and "immutable" in put["CacheControl"]
