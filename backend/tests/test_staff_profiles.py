"""Team profiles: what customers see about stylists, and choosing who to book."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("glow@salon.com")
ANA = auth("ana@salon.com")
BEA = auth("bea@salon.com")
HOST = {"host": "glow.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")
DAY = datetime.now(TZ).date() + timedelta(days=2)


@pytest.fixture
def salon(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Glow", "slug": "glow", "industry": "beauty"}, headers=OWNER).json()["id"]
    ana = client.post(f"/businesses/{bid}/members", json={"email": "ana@salon.com", "role": "staff"}, headers=OWNER).json()["user_id"]
    bea = client.post(f"/businesses/{bid}/members", json={"email": "bea@salon.com", "role": "staff"}, headers=OWNER).json()["user_id"]
    client.patch("/me", json={"display_name": "Ana Lopez"}, headers=ANA)
    hours = [{"weekday": d, "opens": "09:00", "closes": "17:00"} for d in range(7)]
    client.put(f"/businesses/{bid}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 60, "min_notice_minutes": 0, "max_days_ahead": 30, "hours": hours}, headers=OWNER)
    cut = client.post(f"/businesses/{bid}/services", json={"name": "Haircut", "duration_minutes": 60, "price_cents": 4500, "staff_ids": [ana, bea]}, headers=OWNER).json()
    return {"id": bid, "ana": ana, "bea": bea, "cut": cut, "url": f"/businesses/{bid}/staff-profiles"}


ANA_PROFILE = {
    "public_name": "Ana L.",
    "title": "Senior stylist",
    "bio": "Ten years of color and cuts.",
    "photo_url": "https://img.example/ana.jpg",
    "specialties": ["Balayage", " Curly hair ", "Balayage"],
}


def test_staff_edit_their_own_profile_and_managers_edit_anyones(client: TestClient, salon: dict) -> None:
    res = client.put(f"{salon['url']}/{salon['ana']}", json=ANA_PROFILE, headers=ANA)
    assert res.status_code == 200 and res.json()["specialties"] == ["Balayage", "Curly hair"]
    assert res.json()["services"] == ["Haircut"]
    assert client.put(f"{salon['url']}/{salon['bea']}", json={"bio": "hi"}, headers=ANA).status_code == 403
    assert client.put(f"{salon['url']}/{salon['bea']}", json={"bio": "Precision cuts.", "title": "Stylist"}, headers=OWNER).status_code == 200
    assert client.put(f"{salon['url']}/{salon['ana']}", json={"photo_url": "javascript:alert(1)"}, headers=ANA).status_code == 422
    listing = client.get(salon["url"], headers=BEA).json()
    assert [p["has_profile"] for p in listing][:2] == [True, True]


def test_customers_see_the_team_and_choose_a_stylist(client: TestClient, salon: dict) -> None:
    client.put(f"{salon['url']}/{salon['ana']}", json=ANA_PROFILE, headers=ANA)
    team = client.get("/shop/team", params=HOST).json()
    assert [(m["name"], m["title"], m["services"]) for m in team] == [("Ana L.", "Senior stylist", [salon["cut"]["id"]])]
    assert "ana@salon.com" not in str(team) and "bea@salon.com" not in str(team)  # never emails

    staff = client.get("/shop/services", params=HOST).json()[0]["staff"]
    ana = next(s for s in staff if s["id"] == salon["ana"])
    assert (ana["name"], ana["photo_url"]) == ("Ana L.", "https://img.example/ana.jpg")

    start = datetime(DAY.year, DAY.month, DAY.day, 10, tzinfo=TZ).isoformat()
    body = {"service_id": salon["cut"]["id"], "start": start, "staff_id": salon["ana"], "name": "Kim", "email": "kim@mail.com"}
    assert client.post("/shop/bookings", params=HOST, json=body).json()["staff_name"] == "Ana L."


def test_hidden_stylists_cant_be_booked_online(client: TestClient, salon: dict) -> None:
    client.put(f"{salon['url']}/{salon['bea']}", json={"visible": False}, headers=OWNER)
    staff = client.get("/shop/services", params=HOST).json()[0]["staff"]
    assert [s["id"] for s in staff] == [salon["ana"]]
    slots = client.get(f"/shop/services/{salon['cut']['id']}/availability", params={**HOST, "date": DAY.isoformat()}).json()["slots"]
    assert all(s["staff_ids"] == [salon["ana"]] for s in slots)

    client.put(f"{salon['url']}/{salon['ana']}", json={"visible": False}, headers=ANA)
    assert client.get(f"/shop/services/{salon['cut']['id']}/availability", params={**HOST, "date": DAY.isoformat()}).json()["slots"] == []


def test_removing_a_profile_and_leaving_the_team(client: TestClient, salon: dict) -> None:
    client.put(f"{salon['url']}/{salon['ana']}", json=ANA_PROFILE, headers=ANA)
    assert client.delete(f"{salon['url']}/{salon['ana']}", headers=BEA).status_code == 403
    client.delete(f"/businesses/{salon['id']}/members/{salon['ana']}", headers=OWNER)
    assert client.get("/shop/team", params=HOST).json() == []  # former team members disappear
