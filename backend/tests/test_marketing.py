"""Marketing: product feeds, ad tracking IDs, campaigns and where orders came from."""

import csv
import io
import xml.etree.ElementTree as ET

import pytest
from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("maya@boutique.com")
STAFF = auth("sam@boutique.com")
OTHER = auth("leo@luna.com")
HOST = {"host": "mayas.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}
G = "{http://base.google.com/ns/1.0}"


@pytest.fixture
def store(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Maya & Co", "slug": "mayas", "industry": "retail"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "sam@boutique.com", "role": "staff"}, headers=OWNER)
    url = f"/businesses/{bid}/products"
    hat = client.post(url, json={"name": "Hat <b>", "price_cents": 2000, "images": ["https://img.example/hat.jpg"], "category": "Hats"}, headers=OWNER).json()
    dress = client.post(
        url,
        json={
            "name": "Dress",
            "price_cents": 5000,
            "images": ["https://img.example/d1.jpg", "https://img.example/d2.jpg"],
            "options": [{"name": "Size", "values": ["S", "M"]}, {"name": "Fit", "values": ["Slim"]}],
            "variants": [{"values": ["S", "Slim"], "stock": 0}, {"values": ["M", "Slim"], "price_cents": 5500}],
        },
        headers=OWNER,
    ).json()
    client.post(url, json={"name": "No photo", "price_cents": 100}, headers=OWNER)
    client.post(url, json={"name": "Draft", "price_cents": 100, "images": ["https://img.example/x.jpg"], "status": "draft"}, headers=OWNER)
    client.post(f"/businesses/{bid}/sales", json={"name": "Hat sale", "percent_off": 25, "product_ids": [hat["id"]]}, headers=OWNER)
    return {"id": bid, "hat": hat, "dress": dress}


def test_product_feed_for_ad_platforms(client: TestClient, store: dict) -> None:
    xml = client.get("/public/feeds/products.xml", params=HOST)
    assert xml.status_code == 200 and xml.headers["content-type"].startswith("application/xml")
    items = {i.findtext(f"{G}id"): i for i in ET.fromstring(xml.text).iter("item")}
    assert len(items) == 3  # hat + 2 dress sizes; no-photo and draft products left out

    hat = items[store["hat"]["id"]]
    assert hat.findtext(f"{G}title") == "Hat <b>"  # escaped in the XML, read back as text
    assert (hat.findtext(f"{G}price"), hat.findtext(f"{G}sale_price")) == ("20.00 USD", "15.00 USD")
    assert hat.findtext(f"{G}link") == f"http://mayas.kiki.localhost:3000/products/{store['hat']['id']}"
    assert hat.findtext(f"{G}brand") == "Maya & Co" and hat.findtext(f"{G}product_type") == "Hats"

    small, medium = (items[v["id"]] for v in store["dress"]["variants"])
    assert small.findtext(f"{G}item_group_id") == store["dress"]["id"]
    assert (small.findtext(f"{G}size"), small.findtext(f"{G}availability")) == ("S", "out of stock")
    assert (medium.findtext(f"{G}price"), medium.findtext(f"{G}title")) == ("55.00 USD", "Dress - M / Slim")
    assert medium.findtext(f"{G}additional_image_link") == "https://img.example/d2.jpg"

    rows = list(csv.DictReader(io.StringIO(client.get("/public/feeds/products.csv", params=HOST).text)))
    assert len(rows) == 3 and {r["availability"] for r in rows} == {"in stock", "out of stock"}

    overview = client.get(f"/businesses/{store['id']}/marketing", headers=OWNER).json()
    assert overview["feed"]["items"] == 3 and overview["feed"]["products_without_photos"] == 1


def test_feeds_need_products_switched_on(client: TestClient, store: dict) -> None:
    client.put(f"/businesses/{store['id']}/modules", json={"enabled": []}, headers=OWNER)
    assert client.get("/public/feeds/products.xml", params=HOST).status_code == 404
    assert client.get(f"/businesses/{store['id']}/marketing", headers=OWNER).json()["feed"] is None


def test_tracking_ids_are_checked_and_reach_the_store(client: TestClient, store: dict) -> None:
    url = f"/businesses/{store['id']}/marketing/tracking"
    good = {"meta_pixel_id": " 123456789012345 ", "google_tag_id": "g-abc123", "tiktok_pixel_id": "c4abcdefghij12345"}
    saved = client.put(url, json=good, headers=OWNER).json()
    assert saved == {"meta_pixel_id": "123456789012345", "google_tag_id": "G-ABC123", "tiktok_pixel_id": "C4ABCDEFGHIJ12345"}
    info = client.get("/public/business", params=HOST).json()
    assert (info["meta_pixel_id"], info["google_tag_id"]) == ("123456789012345", "G-ABC123")

    # Anything that could inject code into the store's pages is refused.
    for bad in ({"meta_pixel_id": "123');alert(1)//"}, {"google_tag_id": "G-<script>"}, {"tiktok_pixel_id": "x\" onload=\"y"}):
        assert client.put(url, json=bad, headers=OWNER).status_code == 422, bad
    assert client.put(url, json={"meta_pixel_id": ""}, headers=OWNER).json()["meta_pixel_id"] is None
    assert client.put(url, json=good, headers=STAFF).status_code == 403
    assert client.get(f"/businesses/{store['id']}/marketing", headers=OTHER).status_code == 404


def test_campaign_results_from_tracked_links(client: TestClient, store: dict) -> None:
    url = f"/businesses/{store['id']}/marketing/campaigns"
    ig = client.post(url, json={"name": "Summer Sale!", "platform": "instagram", "landing_path": "/products", "spend_cents": 5000}, headers=OWNER).json()
    again = client.post(url, json={"name": "Summer sale", "platform": "tiktok"}, headers=OWNER).json()
    assert (ig["code"], again["code"]) == ("summer-sale", "summer-sale-2")
    assert ig["link"] == "http://mayas.kiki.localhost:3000/products?utm_source=instagram&utm_medium=social&utm_campaign=summer-sale"

    for _ in range(4):
        assert client.post("/public/visit", params=HOST, json={"source": "instagram", "campaign": "summer-sale"}).status_code == 204
    client.post("/public/visit", params=HOST, json={"source": "newsletter"})

    hat = store["hat"]["id"]

    def buy(attribution: dict | None) -> None:
        body = {"items": [{"product_id": hat, "quantity": 2}], "email": "k@mail.com", "name": "K", "shipping_address": ADDRESS, "attribution": attribution}
        assert client.post("/shop/checkout", params=HOST, json=body).status_code == 201

    buy({"source": "instagram", "campaign": "summer-sale"})  # $30.00 (sale price)
    buy({"source": "newsletter"})
    buy(None)

    report = client.get(url, headers=OWNER).json()
    summer = next(c for c in report["campaigns"] if c["id"] == ig["id"])
    assert (summer["visits"], summer["orders"], summer["revenue_cents"]) == (4, 1, 3000)
    assert (summer["conversion_rate"], summer["roas"]) == (0.25, 0.6)
    assert report["other_sources"] == [{"source": "newsletter", "campaign": None, "visits": 1, "orders": 1, "revenue_cents": 3000}]

    # Editing keeps the link; deleting moves its results to other sources.
    edited = client.put(f"{url}/{ig['id']}", json={"name": "Renamed", "platform": "instagram", "spend_cents": 1000}, headers=OWNER).json()
    assert edited["code"] == "summer-sale" and edited["roas"] == 3.0
    client.delete(f"{url}/{ig['id']}", headers=OWNER)
    assert any(s["campaign"] == "summer-sale" for s in client.get(url, headers=OWNER).json()["other_sources"])


def test_bad_attribution_is_refused(client: TestClient, store: dict) -> None:
    assert client.post("/public/visit", params=HOST, json={"source": "<script>"}).status_code == 422
    assert client.post("/public/visit", params={"host": "nobody.kiki.localhost"}, json={"source": "x"}).status_code == 404
    assert client.post(f"/businesses/{store['id']}/marketing/campaigns", json={"name": "x", "platform": "myspace"}, headers=OWNER).status_code == 422
    assert client.post(f"/businesses/{store['id']}/marketing/campaigns", json={"name": "x", "platform": "other", "landing_path": "https://evil.example"}, headers=OWNER).status_code == 422
