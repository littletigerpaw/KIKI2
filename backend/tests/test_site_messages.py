"""Contact form messages: sent from the store (bots caught by the hidden field), emailed to the team (reply goes to
the sender) and the sender, kept in the inbox (new → done → archived), staff can read them."""

from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@msgapp.com")
HOST = {"host": "msgapp.kiki.localhost"}


def test_contact_form_to_inbox(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Glow Beauty", "slug": "msgapp", "industry": "beauty"}, headers=OWNER).json()["id"]
    body = {"name": "Kim Lee", "email": "Kim@Mail.com", "phone": "555 123 4567", "message": "Do you do bridal makeup?",
            "fields": [["Wedding date", "June 12"], ["Party size", "5"], ["", "ignored"]], "form": "Contact us", "page": "/contact"}
    assert client.post("/shop/messages", params=HOST, json={**body, "message": "", "fields": []}).status_code == 422
    assert client.post("/shop/messages", params=HOST, json={**body, "email": "nope"}).status_code == 422
    assert client.post("/shop/messages", params=HOST, json={**body, "website": "http://spam"}).json() == {"ok": True}  # a bot: dropped
    assert client.post("/shop/messages", params=HOST, json=body).status_code == 201

    inbox = client.get(f"/businesses/{bid}/messages", headers=OWNER).json()
    assert inbox["new"] == 1 and len(inbox["messages"]) == 1  # the bot's never arrived
    m = inbox["messages"][0]
    assert (m["email"], m["form"], m["page"]) == ("kim@mail.com", "Contact us", "/contact") and m["fields"] == [["Wedding date", "June 12"], ["Party size", "5"]]
    out = read_outbox()
    alert = next(e for e in out if e["kind"] == "site_message_alert")
    assert alert["to"] == ["owner@msgapp.com"] and alert["reply_to"] == "kim@mail.com" and "bridal makeup" in alert["text"]
    assert any(e["kind"] == "site_message_received" and e["to"] == ["kim@mail.com"] for e in out)

    client.post(f"/businesses/{bid}/members", json={"email": "staff@msgapp.com", "role": "staff"}, headers=OWNER)
    url = f"/businesses/{bid}/messages/{m['id']}"
    assert client.put(url, json={"status": "done"}, headers=auth("staff@msgapp.com")).json()["status"] == "done"
    assert client.get(f"/businesses/{bid}/messages", headers=OWNER).json()["new"] == 0
    client.put(url, json={"status": "archived"}, headers=OWNER)
    assert client.get(f"/businesses/{bid}/messages", headers=OWNER).json()["messages"] == []
    assert len(client.get(f"/businesses/{bid}/messages", params={"show": "archived"}, headers=OWNER).json()["messages"]) == 1
