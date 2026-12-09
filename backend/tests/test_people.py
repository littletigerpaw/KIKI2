"""The customer book: everyone who bought or booked (guests too), their history, notes and tags."""

from fastapi.testclient import TestClient

from tests.test_classes import DESK, KIM, MONDAY, OWNER, at, book, studio  # noqa: F401 (fixture)
from tests.test_classes import HOST as STUDIO


def test_customer_book(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = studio["url"]
    plan = next(p for p in client.get(f"{url}/pack-plans", headers=OWNER).json() if p["name"] == "5-class pack")
    pack = client.post("/shop/packs", params=STUDIO, json={"plan_id": plan["id"]}, headers=KIM).json()
    book(client, studio, at(MONDAY, 18), headers=KIM, pack_id=pack["id"])
    guest = book(client, studio, at(MONDAY, 7), name="Leo Park", email="Leo@Mail.com", phone="512-555-0199").json()
    client.patch(f"{url}/bookings/{guest['id']}", json={"status": "no_show"}, headers=DESK)

    page = client.get(f"{url}/people", headers=DESK).json()
    people = {p["email"]: p for p in page["people"]}
    assert set(people) == {"kim@mail.com", "leo@mail.com"} and page["total"] == 2
    kim, leo = people["kim@mail.com"], people["leo@mail.com"]
    assert kim["has_account"] and kim["spent_cents"] == plan["price_cents"] and kim["visits"] == 2 and kim["sources"] == ["bookings", "packs"]
    assert not leo["has_account"] and leo["name"] == "Leo Park" and leo["phone"] == "512-555-0199" and leo["spent_cents"] == 0

    assert [p["email"] for p in client.get(f"{url}/people", params={"q": "park"}, headers=DESK).json()["people"]] == ["leo@mail.com"]
    assert [p["email"] for p in client.get(f"{url}/people", params={"sort": "spent"}, headers=DESK).json()["people"]][0] == "kim@mail.com"

    d = client.get(f"{url}/people/kim@mail.com", headers=DESK).json()
    assert d["pack_credits"] == 4 and d["no_shows"] == 0
    assert [h["title"] for h in d["history"]][-1] == "Created an account" and any(h["title"] == "Vinyasa Flow (class pack)" for h in d["history"])
    assert client.get(f"{url}/people/LEO@mail.com", headers=DESK).json()["no_shows"] == 1

    saved = client.put(f"{url}/people/leo@mail.com/notes", json={"notes": "Prefers the back row.", "tags": ["VIP", " vip ", "Knee injury"]}, headers=DESK).json()
    assert saved["notes"] == "Prefers the back row." and saved["person"]["tags"] == ["VIP", "Knee injury"] and saved["notes_updated_by"] == "desk@zen.com"
    tagged = client.get(f"{url}/people", params={"tag": "VIP"}, headers=DESK).json()
    assert [p["email"] for p in tagged["people"]] == ["leo@mail.com"] and tagged["tags"] == ["Knee injury", "VIP"]
    assert client.get(f"{url}/people/nobody@mail.com", headers=DESK).status_code == 404
