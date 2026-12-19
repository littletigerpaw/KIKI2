"""Newsletters: opt-in only, one-click unsubscribe, test sends, sending to everyone or a tag."""

from fastapi.testclient import TestClient

from app.emails import clear_outbox, read_outbox
from tests.conftest import auth

OWNER = auth("owner@luna.com")
STAFF = auth("staff@luna.com")
HOST = {"host": "luna.kiki.localhost"}


def test_newsletters(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Luna Boutique", "slug": "luna", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.post(f"{url}/members", json={"email": "staff@luna.com", "role": "staff"}, headers=OWNER)
    clear_outbox()

    # Opting in: the footer form, and the tick box when making an account (off unless ticked).
    assert client.post("/shop/newsletter", params=HOST, json={"email": "Kim@Mail.com", "name": "Kim"}).status_code == 202
    assert client.post("/shop/newsletter", params=HOST, json={"email": "kim@mail.com"}).status_code == 202  # already on: no second welcome
    client.post("/shop/account", params=HOST, json={"display_name": "Leo"}, headers={"Authorization": "Bearer dev-customer:leo@mail.com"})
    client.post("/shop/account", params=HOST, json={"display_name": "Mia", "news_ok": True}, headers={"Authorization": "Bearer dev-customer:mia@mail.com"})
    welcomes = [e for e in read_outbox() if e["kind"] == "subscribed"]
    assert sorted(e["to"][0] for e in welcomes) == ["kim@mail.com", "mia@mail.com"] and "/unsubscribe/" in welcomes[0]["html"]

    assert client.get(f"{url}/newsletters", headers=STAFF).status_code == 403
    o = client.get(f"{url}/newsletters", headers=OWNER).json()
    assert o["subscribers"] == 2 and {s["email"] for s in o["recent"]} == {"kim@mail.com", "mia@mail.com"}
    assert {s["email"]: s["source"] for s in o["recent"]} == {"kim@mail.com": "footer", "mia@mail.com": "account"}

    # Write, test, send.
    body = {"subject": "Winter sale", "body": "30% off everything this weekend.\n\nSee https://luna.example/sale", "button_label": "Shop the sale", "button_path": "/products"}
    n = client.post(f"{url}/newsletters", json=body, headers=OWNER).json()
    assert n["status"] == "draft"
    clear_outbox()
    assert client.post(f"{url}/newsletters/{n['id']}/test", headers=OWNER).json()["sent_to"] == "owner@luna.com"
    test = read_outbox()[0]
    assert test["subject"].startswith("[Test] Winter sale") and test["to"] == ["owner@luna.com"]
    assert 'href="https://luna.example/sale"' in test["html"] and "/products" in test["html"] and "Unsubscribe" in test["html"]

    clear_outbox()
    sent = client.post(f"{url}/newsletters/{n['id']}/send", headers=OWNER).json()
    assert sent["status"] == "sent" and sent["recipients"] == 2
    mails = [e for e in read_outbox() if e["kind"] == "newsletter"]
    assert sorted(e["to"][0] for e in mails) == ["kim@mail.com", "mia@mail.com"]
    assert client.post(f"{url}/newsletters/{n['id']}/send", headers=OWNER).status_code == 409  # only once
    assert client.put(f"{url}/newsletters/{n['id']}", json=body, headers=OWNER).status_code == 409

    # One-click unsubscribe from the link in the email.
    kim_mail = next(e for e in mails if e["to"] == ["kim@mail.com"])
    token = kim_mail["html"].split("/unsubscribe/")[1].split('"')[0]
    info = client.get(f"/shop/unsubscribe/{token}", params=HOST).json()
    assert info == {"store": "Luna Boutique", "email": "k••@mail.com", "subscribed": True}
    assert client.post(f"/shop/unsubscribe/{token}", params=HOST).json()["subscribed"] is False
    assert client.get(f"/shop/unsubscribe/{token}", params={"host": "other.kiki.localhost"}).status_code == 404

    # Tagged sends reach subscribers with that tag only; unsubscribed people never.
    client.put(f"{url}/people/kim@mail.com/notes", json={"tags": ["VIP"]}, headers=OWNER)
    client.put(f"{url}/people/mia@mail.com/notes", json={"tags": ["VIP"]}, headers=OWNER)
    vip = client.post(f"{url}/newsletters", json={**body, "subject": "VIP preview", "tag": "VIP"}, headers=OWNER).json()
    assert client.get(f"{url}/newsletters", headers=OWNER).json()["by_tag"] == {"VIP": 1}
    clear_outbox()
    assert client.post(f"{url}/newsletters/{vip['id']}/send", headers=OWNER).json()["recipients"] == 1
    assert [e["to"][0] for e in read_outbox() if e["kind"] == "newsletter"] == ["mia@mail.com"]
    nobody = client.post(f"{url}/newsletters", json={**body, "tag": "Nope"}, headers=OWNER).json()
    assert client.post(f"{url}/newsletters/{nobody['id']}/send", headers=OWNER).status_code == 409

    # A sign-up block on the Studio site says where they came from; other sources can't be made up.
    assert client.post("/shop/newsletter", params=HOST, json={"email": "ana@mail.com", "source": "site"}).status_code == 202
    assert client.post("/shop/newsletter", params=HOST, json={"email": "bo@mail.com", "source": "account"}).status_code == 422
    sources = {s["email"]: s["source"] for s in client.get(f"{url}/newsletters", headers=OWNER).json()["recent"]}
    assert sources["ana@mail.com"] == "site" and "bo@mail.com" not in sources
