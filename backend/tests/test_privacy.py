"""Deleting a customer's personal data: by the owner (a privacy request) or the customer themselves."""

from fastapi.testclient import TestClient

from tests.test_classes import DESK, KIM, MONDAY, OWNER, at, book, studio  # noqa: F401 (fixture)
from tests.test_classes import HOST as STUDIO


def test_erase_a_customer(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = studio["url"]
    plan = next(p for p in client.get(f"{url}/pack-plans", headers=OWNER).json() if p["name"] == "5-class pack")
    client.post("/shop/packs", params=STUDIO, json={"plan_id": plan["id"]}, headers=KIM)
    b = book(client, studio, at(MONDAY, 18), headers=KIM, phone="512-555-0100", notes="Bad knee").json()
    client.put(f"{url}/people/kim@mail.com/notes", json={"notes": "VIP", "tags": ["VIP"]}, headers=DESK)
    client.post("/shop/newsletter", params=STUDIO, json={"email": "kim@mail.com"})
    before = client.get(f"{url}/reports", params={"start": MONDAY.isoformat(), "end": MONDAY.isoformat()}, headers=OWNER).json()["total_cents"]

    assert client.delete(f"{url}/people/kim@mail.com", headers=DESK).status_code == 403  # owners only
    res = client.delete(f"{url}/people/kim@mail.com", headers=OWNER)
    assert res.status_code == 200 and res.json()["records"] >= 4

    assert client.get(f"{url}/people/kim@mail.com", headers=OWNER).status_code == 404
    assert all(p["email"] != "kim@mail.com" for p in client.get(f"{url}/people", headers=OWNER).json()["people"])
    row = next(x for x in client.get(f"{url}/bookings", params={"start": MONDAY.isoformat()}, headers=OWNER).json() if x["id"] == b["id"])
    assert (row["name"], row["phone"], row["notes"]) == ("Deleted customer", None, None) and row["email"].endswith("@deleted.invalid")
    after = client.get(f"{url}/reports", params={"start": MONDAY.isoformat(), "end": MONDAY.isoformat()}, headers=OWNER).json()["total_cents"]
    assert after == before  # the books still add up
    assert client.get("/shop/account", params=STUDIO, headers=KIM).status_code == 404  # account gone


def test_customer_deletes_their_account(client: TestClient, studio: dict) -> None:  # noqa: F811
    assert client.post("/shop/account/delete", params=STUDIO, headers=KIM).status_code == 204
    assert client.get("/shop/account", params=STUDIO, headers=KIM).status_code == 404
    assert client.post("/shop/account/delete", params=STUDIO).status_code == 401
