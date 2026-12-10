"""Back-in-stock alerts: sign up on a sold-out product or size, emailed once when it's back."""

from fastapi.testclient import TestClient

from app.emails import clear_outbox, read_outbox
from tests.test_commerce import HOST, OWNER, product, store  # noqa: F401 (fixture)


def test_back_in_stock(client: TestClient, store: str) -> None:  # noqa: F811
    hat = product(client, store, "Wool hat", 3000, stock=0)
    url = f"/businesses/{store}/products/{hat}"
    assert client.post(f"/shop/products/{hat}/notify", params=HOST, json={"email": "Kim@Mail.com"}).status_code == 202
    client.post(f"/shop/products/{hat}/notify", params=HOST, json={"email": "kim@mail.com"})  # once is enough
    client.post(f"/shop/products/{hat}/notify", params=HOST, json={"email": "leo@mail.com"})
    listed = next(p for p in client.get(f"/businesses/{store}/products", headers=OWNER).json() if p["id"] == hat)
    assert listed["waiting"] == 2

    body = {k: v for k, v in client.get(url, headers=OWNER).json().items() if k not in ("id", "created_at", "updated_at", "variants", "waiting")}
    clear_outbox()
    assert client.put(url, json={**body, "stock": 5}, headers=OWNER).status_code == 200  # restocked: emails go out right away
    mails = [e for e in read_outbox() if e["kind"] == "back_in_stock"]
    assert sorted(e["to"][0] for e in mails) == ["kim@mail.com", "leo@mail.com"] and "Wool hat" in mails[0]["subject"]
    assert f"/products/{hat}" in mails[0]["html"]
    clear_outbox()
    client.put(url, json={**body, "stock": 4}, headers=OWNER)
    assert [e for e in read_outbox() if e["kind"] == "back_in_stock"] == []  # only once
    assert client.post(f"/shop/products/{hat}/notify", params=HOST, json={"email": "mia@mail.com"}).status_code == 409  # it's in stock now
