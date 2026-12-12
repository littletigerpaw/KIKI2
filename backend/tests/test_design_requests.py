"""Design requests: a customer uploads reference photos and sends their idea; the team invites them to a
consultation, sends a deposit (a quote paid online) or declines; only real images, only at stores with it on."""

import io

from fastapi.testclient import TestClient
from PIL import Image

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@inkiron.com")
ARTIST = auth("artist@inkiron.com")
HOST = {"host": "inkiron.kiki.localhost"}


def _png() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (40, 30), (200, 80, 60)).save(out, "PNG")
    return out.getvalue()


def test_idea_to_deposit(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Ink & Iron", "slug": "inkiron", "industry": "tattoo"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "artist@inkiron.com", "role": "staff"}, headers=OWNER)
    assert client.get("/public/business", params=HOST).json()["takes_design_requests"] is True
    form = client.get("/shop/design-requests", params=HOST).json()
    assert form["min_age"] == 18 and "Medium (palm-sized)" in form["sizes"]

    # Reference photos: real images only.
    assert client.post("/shop/uploads", params=HOST, files={"file": ("x.png", b"<svg onload=alert(1)>", "image/svg+xml")}).status_code == 415
    up = client.post("/shop/uploads", params=HOST, files={"file": ("ref.png", _png(), "image/png")})
    assert up.status_code == 201, up.text
    photo = up.json()["url"]
    assert f"/uploads/{bid}/" in photo

    body = {"name": "Riley Chen", "email": "Riley@Mail.com", "idea": "Fine-line peonies wrapping my forearm, soft shading.",
            "placement": "Forearm", "size": "Medium (palm-sized)", "color": "black_grey", "photos": [photo]}
    assert "18 or older" in client.post("/shop/design-requests", params=HOST, json=body).json()["detail"]
    assert client.post("/shop/design-requests", params=HOST, json={**body, "of_age": True, "photos": ["https://evil.example/x.png"]}).status_code == 422
    made = client.post("/shop/design-requests", params=HOST, json={**body, "of_age": True})
    assert made.status_code == 201 and made.json()["number"] == 1
    out = read_outbox()
    assert any(e["kind"] == "design_request_received" and e["to"] == ["riley@mail.com"] for e in out)
    assert any(e["kind"] == "design_request_alert" and "owner@inkiron.com" in e["to"] for e in out)

    url = f"/businesses/{bid}/design-requests"
    r = client.get(url, headers=ARTIST).json()[0]
    assert r["status"] == "new" and r["photos"] == [photo] and r["placement"] == "Forearm"
    r = client.post(f"{url}/{r['id']}/consult", json={"message": "Love this idea!"}, headers=ARTIST).json()
    assert r["status"] == "consult"
    invite = next(e for e in read_outbox() if e["kind"] == "design_request_consult")
    assert "/book" in invite["text"] and "Love this idea!" in invite["text"]

    assert client.post(f"{url}/{r['id']}/deposit", json={"amount_cents": 15000}, headers=ARTIST).status_code == 403  # owners and admins
    r = client.post(f"{url}/{r['id']}/deposit", json={"amount_cents": 15000, "estimate": "About 3 hours, roughly $450."}, headers=OWNER).json()
    assert r["status"] == "quoted" and r["deposit"] == "sent" and r["deposit_cents"] == 15000
    assert client.post(f"{url}/{r['id']}/deposit", json={"amount_cents": 15000}, headers=OWNER).status_code == 409
    doc = client.get(f"/businesses/{bid}/documents/{r['quote_id']}", headers=OWNER).json()
    assert doc["deposit_cents"] == 15000 and doc["customer_email"] == "riley@mail.com"
    assert any(e["kind"] == "quote_sent" and e["to"] == ["riley@mail.com"] for e in read_outbox())

    r = client.put(f"{url}/{r['id']}", json={"status": "booked", "notes": "Session Jan 12 with Mara"}, headers=ARTIST).json()
    assert (r["status"], r["notes"]) == ("booked", "Session Jan 12 with Mara")


def test_decline_and_off(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Ink & Iron", "slug": "inkiron", "industry": "tattoo"}, headers=OWNER).json()["id"]
    client.post("/shop/design-requests", params=HOST, json={"name": "Sam", "email": "sam@mail.com", "idea": "A portrait of my dog on my back.", "of_age": True})
    r = client.get(f"/businesses/{bid}/design-requests", headers=OWNER).json()[0]
    client.post(f"/businesses/{bid}/design-requests/{r['id']}/decline", json={"message": "We don't do portraits; try Studio Nine."}, headers=OWNER)
    assert any(e["kind"] == "design_request_declined" and "Studio Nine" in e["text"] for e in read_outbox())
    client.post("/businesses", json={"name": "Shop", "slug": "plainshop", "industry": "retail"}, headers=OWNER)
    shop = {"host": "plainshop.kiki.localhost"}
    assert client.post("/shop/uploads", params=shop, files={"file": ("ref.png", _png(), "image/png")}).status_code == 404
    assert client.get("/shop/design-requests", params=shop).status_code == 404
