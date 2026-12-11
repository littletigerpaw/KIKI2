"""Intake forms on bookings: a spa's intake form is required for its treatments; the team sees how many
have signed on the schedule and can read every answer before the visit."""

import re
from datetime import date

from fastapi.testclient import TestClient

from tests.conftest import auth
from tests.test_waivers import person

SPA = auth("owner@calm.com")
HOST = {"host": "calmspa.kiki.localhost"}


def test_intake_answers_on_the_booking(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Calm Spa", "slug": "calmspa", "industry": "wellness"}, headers=SPA).json()["id"]
    services = {s["name"]: s for s in client.get(f"/businesses/{bid}/services", headers=SPA).json()}
    massage = services["Swedish massage (60 min)"]
    open_days = client.get(f"/shop/services/{massage['id']}/days", params=HOST).json()["days"]
    day = date.fromisoformat(open_days[1])  # not today (the notice period could rule out the rest of today)
    start = client.get(f"/shop/services/{massage['id']}/availability", params={**HOST, "date": day.isoformat()}).json()["slots"][0]["start"]
    booked = client.post("/shop/bookings", params=HOST, json={"service_id": massage["id"], "start": start, "name": "Kim Lee", "email": "kim@mail.com"})
    assert booked.status_code == 201, booked.text
    b = booked.json()
    assert b["waiver_url"]

    team = client.get(f"/businesses/{bid}/bookings", params={"start": day.isoformat()}, headers=SPA).json()
    row = next(x for x in team if x["id"] == b["id"])
    assert (row["forms_needed"], row["forms_signed"]) == (1, 0)

    token = re.search(r"/waiver/([\w-]+)", b["waiver_url"]).group(1)
    page = client.get(f"/shop/waivers/{token}", params=HOST).json()
    intake = page["forms"][0]
    assert "conditions" in [q["id"] for q in intake["questions"]]
    answers = {intake["id"]: {"conditions": "Sore left shoulder", "pressure": "Firm"}}  # per form
    signed = client.post(f"/shop/waivers/{token}", params=HOST, json={**person("Kim Lee"), "answers": answers})
    assert signed.status_code == 200, signed.text

    row = next(x for x in client.get(f"/businesses/{bid}/bookings", params={"start": day.isoformat()}, headers=SPA).json() if x["id"] == b["id"])
    assert (row["forms_needed"], row["forms_signed"]) == (1, 1)
    forms = client.get(f"/businesses/{bid}/bookings/{b['id']}/forms", headers=SPA).json()
    assert forms["signed"] == 1 and forms["forms"][0]["participant_name"] == "Kim Lee"
    assert "Sore left shoulder" in str(forms["forms"][0]["answers"])
    assert client.get(f"/businesses/{bid}/bookings/{b['id']}/forms", headers=auth("stranger@x.com")).status_code == 404
