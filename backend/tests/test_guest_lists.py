"""Guest lists: the team's lists for an event date, joining on the store, a promoter's link, limits,
the door, and guests cancelling their own spot."""

from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.test_events import DOOR, HOST, OWNER, venue  # noqa: F401 (fixture)


def _list(client: TestClient, venue: dict, **body) -> dict:  # noqa: F811
    res = client.post(f"{venue['url']}/event-dates/{venue['date']['id']}/guest-lists", json={"name": "Guest list", **body}, headers=OWNER)
    assert res.status_code == 201, res.text
    return res.json()


def test_store_sign_up_limits_and_the_door(client: TestClient, venue: dict) -> None:  # noqa: F811
    assert client.post(f"{venue['url']}/event-dates/{venue['date']['id']}/guest-lists", json={"name": "x"}, headers=DOOR).status_code == 403
    gl = _list(client, venue, perk="Free entry before 11pm", capacity=4, max_plus=2)
    _list(client, venue, name="Private", public=False)

    public = client.get(f"/shop/event-dates/{venue['date']['id']}/guest-lists", params=HOST).json()
    assert [p["name"] for p in public] == ["Guest list"] and public[0]["spots_left"] == 4 and public[0]["open"]

    join = f"/shop/guest-lists/{gl['id']}/join"
    me = client.post(join, params=HOST, json={"name": "Kim Lee", "email": "Kim@Mail.com", "plus": 2})
    assert me.status_code == 201 and me.json()["perk"] == "Free entry before 11pm"
    mail = next(e for e in read_outbox() if e["kind"] == "guest_list")
    assert mail["to"] == ["kim@mail.com"] and "Jazz on the patio" in mail["subject"]
    assert client.post(join, params=HOST, json={"name": "Kim again", "email": "kim@mail.com"}).status_code == 409  # once per list
    assert client.post(join, params=HOST, json={"name": "Big group", "email": "b@mail.com", "plus": 3}).status_code == 422  # max 2 plus-ones
    assert client.post(join, params=HOST, json={"name": "Pair", "email": "p@mail.com", "plus": 1}).json()["detail"] == "Only 1 spot left on this list"
    assert client.post(join, params=HOST, json={"name": "Solo", "email": "s@mail.com"}).status_code == 201
    assert client.get(f"/shop/event-dates/{venue['date']['id']}/guest-lists", params=HOST).json()[0]["open"] is False  # full

    # The door (staff): the team can still add someone, then checks people in with how many came.
    added = client.post(f"{venue['url']}/guest-lists/{gl['id']}/entries", json={"name": "DJ's cousin", "plus": 4}, headers=DOOR)
    assert added.status_code == 201 and added.json()["people"] == 9
    lists = client.get(f"{venue['url']}/event-dates/{venue['date']['id']}/guest-lists", headers=DOOR).json()
    kim = next(e for e in lists[0]["entries"] if e["name"] == "Kim Lee")
    assert client.patch(f"{venue['url']}/guest-entries/{kim['id']}", json={"arrived": 4}, headers=DOOR).status_code == 422  # list for 3
    assert client.patch(f"{venue['url']}/guest-entries/{kim['id']}", json={"arrived": 2}, headers=DOOR).json()["arrived"] == 2
    assert client.get(f"{venue['url']}/event-dates/{venue['date']['id']}/guest-lists", headers=DOOR).json()[0]["arrived"] == 2
    assert client.patch(f"{venue['url']}/guest-entries/{kim['id']}", json={"arrived": 0}, headers=DOOR).json()["arrived_at"] is None  # undo


def test_promoter_link_and_cancelling_your_spot(client: TestClient, venue: dict) -> None:  # noqa: F811
    gl = _list(client, venue, name="DJ Mike's list", promoter="DJ Mike", public=False, max_plus=1)
    token = gl["share_token"]
    page = client.get(f"/shop/guest-lists/promoter/{token}", params=HOST).json()
    assert page["list_name"] == "DJ Mike's list" and page["guests"] == [] and page["open"]
    added = client.post(f"/shop/guest-lists/promoter/{token}/entries", params=HOST, json={"name": "Ana Ruiz", "email": "ana@mail.com", "plus": 1})
    assert added.status_code == 201 and added.json()["guests"] == [{"name": "Ana Ruiz", "plus": 1, "arrived": 0}]  # no emails shown
    assert client.post(f"/shop/guest-lists/{gl['id']}/join", params=HOST, json={"name": "x", "email": "x@x.com"}).status_code == 404  # private

    renewed = client.post(f"{venue['url']}/guest-lists/{gl['id']}/new-link", headers=OWNER).json()
    assert renewed["share_token"] != token and client.get(f"/shop/guest-lists/promoter/{token}", params=HOST).status_code == 404

    link = next(e for e in read_outbox() if e["kind"] == "guest_list")["text"].split("\n")[-1]
    mine = link.rsplit("/", 1)[1]
    assert client.get(f"/shop/guest-list/{mine}", params=HOST).json()["cancelled"] is False
    assert client.post(f"/shop/guest-list/{mine}/cancel", params=HOST).json()["cancelled"] is True
    assert client.get(f"{venue['url']}/event-dates/{venue['date']['id']}/guest-lists", headers=OWNER).json()[0]["people"] == 0


def test_door_dates(client: TestClient, venue: dict) -> None:  # noqa: F811
    # The fixture's date is 5 days out: not tonight.
    assert client.get(f"{venue['url']}/door/dates", headers=DOOR).json() == []
    from datetime import UTC, datetime, timedelta
    soon = (datetime.now(UTC) + timedelta(hours=3)).isoformat()
    client.post(f"{venue['url']}/events/{venue['event']['id']}/dates", json={"starts_at": soon, "capacity": 50}, headers=OWNER)
    dates = client.get(f"{venue['url']}/door/dates", headers=DOOR).json()
    assert len(dates) == 1 and dates[0]["event_name"] == "Jazz on the patio"
