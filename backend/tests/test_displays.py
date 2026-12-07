"""Customer screens: pairing with a code, showing the sale, the customer's tip and signature."""

import pytest
from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@screen.com")
HOST = {"host": "screen.kiki.localhost"}
SIG = "data:image/png;base64," + "iVBORw0KGgo" + "A" * 400


@pytest.fixture
def biz(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Screen Cafe", "slug": "screen", "industry": "retail"}, headers=OWNER).json()["id"]
    return {"id": bid, "url": f"/businesses/{bid}/pos/displays"}


def test_pair_show_tip_and_sign(client: TestClient, biz: dict) -> None:
    d = client.post(biz["url"], headers=OWNER).json()
    assert len(d["code"]) == 6 and d["paired"] is False
    assert client.post("/shop/displays/pair", params=HOST, json={"code": "000000" if d["code"] != "000000" else "111111"}).status_code == 404
    token = client.post("/shop/displays/pair", params=HOST, json={"code": d["code"]}).json()["token"]
    assert client.post("/shop/displays/pair", params=HOST, json={"code": d["code"]}).status_code == 404  # codes work once
    status = client.get(f"{biz['url']}/{d['id']}", headers=OWNER).json()
    assert (status["paired"], status["online"], status["code"]) == (True, True, None)

    show = lambda body: client.put(f"{biz['url']}/{d['id']}/state", json=body, headers=OWNER)  # noqa: E731
    show({"phase": "cart", "lines": [{"name": "Latte", "quantity": 2, "line_total_cents": 900}], "total_cents": 900, "due_cents": 900})
    seen = client.get(f"/shop/displays/{token}", params=HOST).json()
    assert (seen["business_name"], seen["state"]["phase"], seen["state"]["total_cents"]) == ("Screen Cafe", "cart", 900)
    assert client.post(f"/shop/displays/{token}/tip", params=HOST, json={"tip_cents": 135}).status_code == 409  # not asked yet
    show({"phase": "tip", "tip_base_cents": 900, "total_cents": 900, "due_cents": 900})
    client.post(f"/shop/displays/{token}/tip", params=HOST, json={"tip_cents": 180})
    assert client.get(f"{biz['url']}/{d['id']}", headers=OWNER).json()["tip_cents"] == 180

    sale = client.post(f"/businesses/{biz['id']}/pos/sales", json={"custom": [{"name": "Latte", "price_cents": 450, "quantity": 2}], "tip_cents": 180}, headers=OWNER).json()
    show({"phase": "sign", "order_id": sale["order"]["id"], "total_cents": 1080, "due_cents": 1080})
    assert client.post(f"/shop/displays/{token}/signature", params=HOST, json={"signature_png": "nope"}).status_code == 422
    done = client.post(f"/shop/displays/{token}/signature", params=HOST, json={"signature_png": SIG}).json()
    assert done["state"]["phase"] == "done" and done["signed"] is True
    day = client.get(f"/businesses/{biz['id']}/pos/summary", headers=OWNER).json()
    assert day["sales"][0]["signed"] is True and day["tips_cents"] == 180

    client.delete(f"{biz['url']}/{d['id']}", headers=OWNER)
    assert client.get(f"/shop/displays/{token}", params=HOST).status_code == 404
