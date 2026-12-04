"""Waivers & forms: attached to tours, events, services and membership plans; every person in a
group signs (a guardian for minors); signatures keep what was agreed to; the team sees who signed."""

import re
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests import test_bookings as salon_tests
from tests.conftest import auth
from tests.test_bookings import salon  # noqa: F401  (fixture)

OWNER = auth("owner@paddle.com")
HOST = {"host": "paddle.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")
SIG = "data:image/png;base64," + "iVBORw0KGgo" + "A" * 400
FORM = {
    "name": "Kayak liability waiver",
    "body": "I understand paddling has risks, including capsizing and cold water...",
    "questions": [
        {"id": "swim", "label": "Can you swim?", "type": "yes_no", "required": True},
        {"id": "contact", "label": "Emergency contact (name and phone)", "type": "text", "required": True},
        {"id": "level", "label": "Experience", "type": "choice", "options": ["None", "Some", "Lots"]},
    ],
    "applies_to": [{"kind": "tour"}],
}


@pytest.fixture
def paddle(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Paddle Co", "slug": "paddle", "industry": "travel"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    tour = client.post(f"{url}/tours", json={"name": "Sunset kayak", "duration_minutes": 120, "ticket_types": [{"name": "Adult", "price_cents": 4500}]}, headers=OWNER).json()
    day = datetime.now(TZ).date() + timedelta(days=3)
    dep = client.post(f"{url}/tours/{tour['id']}/departures", json={"starts_at": datetime(day.year, day.month, day.day, 18, 0, tzinfo=TZ).isoformat(), "capacity": 10}, headers=OWNER).json()[0]
    return {"id": bid, "url": url, "tour": tour, "dep": dep}


def buy(client: TestClient, paddle: dict, qty: int) -> dict:
    return client.post("/shop/tickets", params=HOST, json={"session_id": paddle["dep"]["id"], "lines": [{"type": "Adult", "quantity": qty}],
                                                           "name": "Kim Lee", "email": "kim@mail.com"}).json()


def person(name: str, dob: str = "1990-05-01", **extra) -> dict:
    return {"participant_name": name, "participant_dob": dob, "agree": True, "signed_name": name, "signature_png": SIG, **extra}


def test_a_group_signs_before_the_tour(client: TestClient, paddle: dict) -> None:
    form = client.post(f"{paddle['url']}/waiver-forms", json=FORM, headers=OWNER).json()
    placed = buy(client, paddle, 3)
    page = client.get(f"/shop/tickets/{placed['order']['id']}", params={**HOST, "key": placed["access_key"]}).json()
    assert (page["waivers_needed"], page["waivers_signed"]) == (3, 0)
    email = [e for e in read_outbox() if e["kind"] == "waiver_request"][0]
    assert "3 people" in email["html"]
    token = re.search(r"/waiver/([\w-]+)", page["waiver_url"]).group(1)

    shown = client.get(f"/shop/waivers/{token}", params=HOST).json()
    assert [f["name"] for f in shown["forms"]] == ["Kayak liability waiver"] and shown["needed"] == 3
    url = f"/shop/waivers/{token}"
    answers = {form["id"]: {"swim": True, "contact": "Ana 512-555-0100", "level": "Some"}}
    assert client.post(url, params=HOST, json={**person("Kim Lee"), "agree": False, "answers": answers}).status_code == 422
    assert client.post(url, params=HOST, json={**person("Kim Lee"), "signature_png": "nope", "answers": answers}).status_code == 422
    assert client.post(url, params=HOST, json={**person("Kim Lee"), "answers": {form["id"]: {"swim": True}}}).status_code == 422  # contact needed
    assert client.post(url, params=HOST, json={**person("Kim Lee"), "answers": {form["id"]: {**answers[form["id"]], "level": "Pro"}}}).status_code == 422
    # A 12-year-old: a guardian must sign.
    kid = person("Mia Lee", (date.today() - timedelta(days=12 * 366)).isoformat(), answers=answers)
    assert client.post(url, params=HOST, json=kid).status_code == 422
    assert client.post(url, params=HOST, json={**kid, "guardian_name": "Kim Lee", "signed_name": "Kim Lee"}).json()["signed"] == 1
    client.post(url, params=HOST, json={**person("Kim Lee"), "answers": answers})
    after = client.post(url, params=HOST, json={**person("Ben Lee"), "answers": answers}).json()
    assert (after["signed"], after["signers"]) == (3, ["Ben", "Kim", "Mia"])
    assert client.post(url, params=HOST, json={**person("Extra Person"), "answers": answers}).status_code == 409

    guests = client.get(f"{paddle['url']}/sessions/{paddle['dep']['id']}/manifest", headers=OWNER).json()
    assert (guests[0]["waivers_needed"], guests[0]["waivers_signed"]) == (3, 3)
    code = placed["order"]["tickets"][0]["code"]
    assert client.post(f"{paddle['url']}/tickets/check-in", json={"code": code}, headers=OWNER).json()["waivers_missing"] == 0

    signed = client.get(f"{paddle['url']}/waiver-signatures", params={"q": "mia"}, headers=OWNER).json()
    assert len(signed) == 1 and signed[0]["guardian_name"] == "Kim Lee" and signed[0]["label"].startswith("Sunset kayak")
    detail = client.get(f"{paddle['url']}/waiver-signatures/{signed[0]['id']}", headers=OWNER).json()
    assert detail["body"] == FORM["body"] and detail["answers"][0] == {"label": "Can you swim?", "answer": True} and detail["ip_address"]
    assert client.get(f"{paddle['url']}/waiver-pending", headers=OWNER).json() == []  # everyone signed


def test_new_wording_is_a_new_version_and_missing_shows_at_check_in(client: TestClient, paddle: dict) -> None:
    form = client.post(f"{paddle['url']}/waiver-forms", json={**FORM, "questions": []}, headers=OWNER).json()
    placed = buy(client, paddle, 2)
    token = re.search(r"/waiver/([\w-]+)", [e for e in read_outbox() if e["kind"] == "waiver_request"][0]["html"]).group(1)
    client.post(f"/shop/waivers/{token}", params=HOST, json=person("Kim Lee"))
    edited = client.put(f"{paddle['url']}/waiver-forms/{form['id']}", json={**FORM, "questions": [], "body": "New wording."}, headers=OWNER).json()
    assert edited["version"] == 2 and edited["signed"] == 1
    sig = client.get(f"{paddle['url']}/waiver-signatures", headers=OWNER).json()[0]
    assert client.get(f"{paddle['url']}/waiver-signatures/{sig['id']}", headers=OWNER).json()["body"] == FORM["body"]  # what they agreed to
    code = placed["order"]["tickets"][0]["code"]
    assert client.post(f"{paddle['url']}/tickets/check-in", json={"code": code}, headers=OWNER).json()["waivers_missing"] == 1
    pending = client.get(f"{paddle['url']}/waiver-pending", headers=OWNER).json()
    assert (pending[0]["needed"], pending[0]["signed"]) == (2, 1)
    assert client.delete(f"{paddle['url']}/waiver-forms/{form['id']}", headers=OWNER).status_code == 409  # signed: switch off instead


def test_only_matching_tours_and_walk_ins(client: TestClient, paddle: dict) -> None:
    other = client.post(f"{paddle['url']}/tours", json={"name": "Brewery walk", "duration_minutes": 90, "ticket_types": [{"name": "Adult", "price_cents": 3000}]}, headers=OWNER).json()
    form = client.post(f"{paddle['url']}/waiver-forms", json={**FORM, "questions": [], "applies_to": [{"kind": "tour", "id": other["id"]}]}, headers=OWNER).json()
    placed = buy(client, paddle, 1)  # the kayak tour: this form isn't for it
    assert client.get(f"/shop/tickets/{placed['order']['id']}", params={**HOST, "key": placed["access_key"]}).json()["waiver_url"] is None
    walk_in = client.get(f"/shop/waiver-forms/{form['id']}", params=HOST).json()
    assert walk_in["needed"] is None and walk_in["forms"][0]["name"] == FORM["name"]
    assert client.post(f"/shop/waiver-forms/{form['id']}", params=HOST, json=person("Walk In")).status_code == 201
    assert [o["name"] for o in client.get(f"{paddle['url']}/waiver-options", headers=OWNER).json()] == ["Sunset kayak", "Brewery walk"]


def test_appointments_and_memberships_too(client: TestClient, salon: dict) -> None:  # noqa: F811
    url = f"/businesses/{salon['id']}"
    client.post(f"{url}/waiver-forms", json={"name": "Client intake", "kind": "intake", "ask_age": False, "applies_to": [{"kind": "service", "id": salon["cut"]["id"]}],
                                             "questions": [{"id": "allergies", "label": "Any allergies?", "type": "long_text"}]}, headers=salon_tests.OWNER)
    booked = salon_tests.book(client, salon["cut"], salon_tests.at(10)).json()
    assert booked["waiver_url"] and "/waiver/" in booked["waiver_url"]
    client.put(f"{url}/modules", json={"enabled": ["bookings", "memberships", "waivers"]}, headers=salon_tests.OWNER)
    plan = client.post(f"{url}/member-plans", json={"name": "Glow club", "price_cents": 4900, "interval": "month"}, headers=salon_tests.OWNER).json()
    client.post(f"{url}/waiver-forms", json={"name": "Membership terms", "ask_age": False, "applies_to": [{"kind": "plan"}]}, headers=salon_tests.OWNER)
    joined = client.post(f"/shop/member-plans/{plan['id']}/join", params=salon_tests.HOST, json={"name": "Kim Lee", "email": "kim@mail.com"}).json()
    card = client.get(f"/shop/members/{joined['member_id']}", params={**salon_tests.HOST, "key": joined["access_key"]}).json()
    token = re.search(r"/waiver/([\w-]+)", card["waiver_url"]).group(1)
    client.post(f"/shop/waivers/{token}", params=salon_tests.HOST, json={**person("Kim Lee"), "participant_dob": None})
    assert client.get(f"/shop/members/{joined['member_id']}", params={**salon_tests.HOST, "key": joined["access_key"]}).json()["waiver_url"] is None
    # With the module off, nothing is asked.
    client.put(f"{url}/modules", json={"enabled": ["bookings"]}, headers=salon_tests.OWNER)
    assert salon_tests.book(client, salon["cut"], salon_tests.at(9)).json()["waiver_url"] is None
