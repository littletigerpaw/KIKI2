"""Loyalty: account holders earn per visit (or per $1) from when the program starts; a full card
becomes store credit (a gift card code) that's emailed and shown on their card."""

from fastapi.testclient import TestClient

from app.emails import clear_outbox, read_outbox
from tests.test_classes import DESK, KIM, OWNER, studio  # noqa: F401 (fixture)
from tests.test_classes import HOST as STUDIO


def sell(client: TestClient, url: str, email: str, cents: int = 2500):
    res = client.post(f"{url}/pos/sales", json={"custom": [{"name": "Smoothie", "price_cents": cents}], "method": "cash", "email": email}, headers=DESK)
    assert res.status_code == 201, res.text


def test_loyalty_card(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = studio["url"]
    on = [m["module"] for m in client.get(url, headers=OWNER).json()["modules"] if m["enabled"]]
    client.put(f"{url}/modules", json={"enabled": [*on, "loyalty"]}, headers=OWNER)
    sell(client, url, "kim@mail.com")  # before the program starts: doesn't count

    assert client.put(f"{url}/loyalty", json={"earn": "visit", "reward_at": 3, "reward_cents": 1000}, headers=DESK).status_code == 403
    prog = client.put(f"{url}/loyalty", json={"earn": "visit", "reward_at": 3, "reward_cents": 1000}, headers=OWNER).json()
    assert prog["settings"]["since"] and prog["members"] == []

    clear_outbox()
    sell(client, url, "kim@mail.com")
    sell(client, url, "kim@mail.com")
    sell(client, url, "guest@mail.com")  # no account: no stamps
    card = client.get("/shop/loyalty", params=STUDIO, headers=KIM).json()
    assert card["balance"] == 2 and card["reward_at"] == 3 and card["rewards"] == []

    sell(client, url, "kim@mail.com")  # the 3rd: a reward
    card = client.get("/shop/loyalty", params=STUDIO, headers=KIM).json()
    assert card["balance"] == 0 and len(card["rewards"]) == 1 and card["rewards"][0]["balance_cents"] == 1000
    code = card["rewards"][0]["code"]
    mail = next(e for e in read_outbox() if e["kind"] == "loyalty_reward")
    assert mail["to"] == ["kim@mail.com"] and code in mail["html"]
    bal = client.get("/shop/gift-cards/balance", params={**STUDIO, "code": code})
    assert bal.status_code == 200 and bal.json()["balance_cents"] == 1000  # a real gift card, usable at any checkout
    card_again = client.get("/shop/loyalty", params=STUDIO, headers=KIM).json()
    assert len(card_again["rewards"]) == 1  # each sale counts once

    # The team adds stamps by hand (and can't take more than they have).
    assert client.post(f"{url}/loyalty/adjust", json={"email": "kim@mail.com", "points": -5}, headers=DESK).status_code == 409
    prog = client.post(f"{url}/loyalty/adjust", json={"email": "kim@mail.com", "points": 2, "reason": "Missed visit"}, headers=DESK).json()
    kim = next(m for m in prog["members"] if m["email"] == "kim@mail.com")
    assert (kim["balance"], kim["rewards"]) == (2, 1) and prog["rewards_issued"] == 1 and prog["rewards_cents"] == 1000
    assert all(m["email"] != "guest@mail.com" for m in prog["members"])


def test_points_per_dollar(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = studio["url"]
    on = [m["module"] for m in client.get(url, headers=OWNER).json()["modules"] if m["enabled"]]
    client.put(f"{url}/modules", json={"enabled": [*on, "loyalty"]}, headers=OWNER)
    client.put(f"{url}/loyalty", json={"earn": "dollar", "reward_at": 100, "reward_cents": 500}, headers=OWNER)
    sell(client, url, "kim@mail.com", 4599)  # $45.99 -> 45 points
    assert client.get("/shop/loyalty", params=STUDIO, headers=KIM).json()["balance"] == 45
