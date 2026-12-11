"""Service add-ons: chosen when booking, they add to the price and the length (so the appointment
needs a longer free time), and a moved booking keeps them."""

from fastapi.testclient import TestClient

from tests.test_bookings import DAY, HOST, OWNER, at, book, salon, slots  # noqa: F401 (fixture)

ADD_ONS = [{"name": "Deep conditioning", "price_cents": 1500, "minutes": 60}, {"name": "Scalp massage", "price_cents": 1000, "minutes": 0}]


def _with_add_ons(client: TestClient, salon: dict) -> dict:  # noqa: F811
    cut = salon["cut"]
    body = {k: cut[k] for k in ("name", "description", "duration_minutes", "buffer_minutes", "price_cents", "capacity", "staff_ids", "active")}
    url = f"/businesses/{salon['id']}/services/{cut['id']}"
    assert client.put(url, json={**body, "add_ons": [*ADD_ONS, {"name": " scalp massage ", "price_cents": 1}]}, headers=OWNER).status_code == 422
    saved = client.put(url, json={**body, "add_ons": ADD_ONS}, headers=OWNER)
    assert saved.status_code == 200, saved.text
    return saved.json()


def test_add_ons_change_price_and_length(client: TestClient, salon: dict) -> None:  # noqa: F811
    cut = _with_add_ons(client, salon)
    shown = next(s for s in client.get("/shop/services", params=HOST).json() if s["name"] == "Haircut")
    assert [a["name"] for a in shown["add_ons"]] == ["Deep conditioning", "Scalp massage"]

    plain = [s["start"][11:16] for s in slots(client, cut)]
    res = client.get(f"/shop/services/{cut['id']}/availability", params={**HOST, "date": DAY.isoformat(), "add_ons": ["Deep conditioning"]})
    longer = [s["start"][11:16] for s in res.json()["slots"]]
    assert plain[-1] == "11:00" and longer[-1] == "10:00"  # open until 12: a 2-hour visit must start by 10

    assert book(client, cut, at(11), add_ons=["Deep conditioning"]).status_code == 409
    assert book(client, cut, at(10), add_ons=["Blow-dry"]).status_code == 422
    assert book(client, salon["tour"], at(10), add_ons=["Scalp massage"]).status_code == 422  # classes don't take add-ons
    made = book(client, cut, at(10), add_ons=["Scalp massage", "Deep conditioning"])
    assert made.status_code == 201, made.text
    b = made.json()
    assert b["price_cents"] == 4500 + 1500 + 1000 and b["ends_at"][11:16] == "12:00"
    assert [a["name"] for a in b["add_ons"]] == ["Deep conditioning", "Scalp massage"]

    moved = client.post(f"/businesses/{salon['id']}/bookings/{b['id']}/move", json={"start": at(9)}, headers=OWNER)
    assert moved.status_code == 200, moved.text
    assert moved.json()["ends_at"][11:16] == "11:00"  # still two hours long
