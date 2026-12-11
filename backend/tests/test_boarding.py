"""Boarding stays: rental items of kind "boarding" (drop off / pick up), each stay for one of the
customer's pets; suites can't be overbooked (the rentals engine)."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from tests.test_profiles import HOST, KIM, OWNER


def test_a_dogs_weekend_stay(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Paw Spa", "slug": "pawspa", "industry": "pets"}, headers=OWNER).json()["id"]
    items = {i["name"]: i for i in client.get("/shop/rentals", params=HOST).json()}
    suite = items["Dog boarding (standard suite)"]
    assert suite["kind"] == "boarding" and suite["rate_unit"] == "night" and suite["units"] == 8

    friday = date.today() + timedelta(days=(4 - date.today().weekday()) % 7 + 7)
    body = {"item_id": suite["id"], "start_date": friday.isoformat(), "length": 3, "name": "Kim Lee", "email": "kim@mail.com"}
    assert "which pet" in client.post("/shop/rentals", params=HOST, json=body).json()["detail"]
    stay = client.post("/shop/rentals", params=HOST, headers=KIM, json={**body, "new_profile": {"name": "Bruno", "details": {"species": "Dog", "size": "Large (50–90 lb)"}}})
    assert stay.status_code == 201, stay.text
    r = stay.json()["rental"]
    assert r["profile_summary"].startswith("Bruno") and r["total_cents"] == 3 * 5500

    page = client.get(f"/shop/rental-bookings/{r['id']}", params={**HOST, "key": stay.json()["access_key"]}).json()
    assert page["kind"] == "boarding" and page["rental"]["profile_summary"].startswith("Bruno")
    team = client.get(f"/businesses/{bid}/rentals", headers=OWNER).json()
    assert team[0]["profile_summary"].startswith("Bruno")
    assert [p["name"] for p in client.get("/shop/profiles", params=HOST, headers=KIM).json()] == ["Bruno"]  # saved for next time
