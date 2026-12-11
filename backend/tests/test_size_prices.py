"""Price and length by pet size: the store shows times that fit the pet's size, charges its price, and
a moved booking keeps its length."""

from datetime import datetime

from fastapi.testclient import TestClient

from tests.test_profiles import HOST, OWNER, _book


def test_bigger_dogs_cost_more_and_take_longer(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Paw Spa", "slug": "pawspa", "industry": "pets"}, headers=OWNER).json()["id"]
    bath = next(s for s in client.get("/shop/services", params=HOST).json() if s["name"] == "Bath & brush")
    sizes = {o["size"]: o for o in bath["size_options"]}
    small, xl = "Small (under 20 lb)", "Extra large (90+ lb)"
    assert (sizes[small]["price_cents"], sizes[xl]["price_cents"], sizes[xl]["minutes"]) == (4500, 8000, 90)

    day = client.get(f"/shop/services/{bath['id']}/days", params=HOST).json()["days"][1]
    def last(size: str) -> str:
        r = client.get(f"/shop/services/{bath['id']}/availability", params={**HOST, "date": day, "size": size}).json()["slots"]
        return r[-1]["start"]
    assert datetime.fromisoformat(last(xl)) < datetime.fromisoformat(last(small))  # a 90-minute groom has to start earlier

    start = last(xl)
    made = _book(client, bath, start, new_profile={"name": "Bruno", "details": {"species": "Dog", "size": xl}})
    assert made.status_code == 201, made.text
    b = made.json()
    assert b["price_cents"] == 8000 and b["size"] == xl
    assert (datetime.fromisoformat(b["ends_at"]) - datetime.fromisoformat(b["starts_at"])).total_seconds() == 90 * 60

    first = client.get(f"/shop/services/{bath['id']}/availability", params={**HOST, "date": day, "size": xl}).json()["slots"][0]["start"]
    moved = client.post(f"/businesses/{bid}/bookings/{b['id']}/move", json={"start": first}, headers=OWNER).json()
    assert (datetime.fromisoformat(moved["ends_at"]) - datetime.fromisoformat(moved["starts_at"])).total_seconds() == 90 * 60
