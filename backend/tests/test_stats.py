"""The dashboard home numbers."""

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("maya@boutique.com")
OTHER = auth("leo@luna.com")
HOST = {"host": "mayas.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}


def test_dashboard_numbers(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Mayas", "slug": "mayas", "industry": "retail"}, headers=OWNER).json()["id"]
    hat = client.post(f"/businesses/{bid}/products", json={"name": "Hat", "price_cents": 2000, "stock": 6}, headers=OWNER).json()["id"]
    client.post(
        f"/businesses/{bid}/products",
        json={
            "name": "Dress",
            "price_cents": 5000,
            "options": [{"name": "Size", "values": ["S", "M"]}],
            "variants": [{"values": ["S"], "stock": 1}, {"values": ["M"], "stock": 40}],
        },
        headers=OWNER,
    )
    client.post("/shop/account", params=HOST, json={"display_name": "Kim"}, headers={"Authorization": "Bearer dev-customer:kim@mail.com"})

    def buy(qty: int) -> str:
        body = {"items": [{"product_id": hat, "quantity": qty}], "email": "k@mail.com", "name": "K", "shipping_address": ADDRESS}
        return client.post("/shop/checkout", params=HOST, json=body).json()["id"]

    buy(1)
    cancelled = buy(2)
    client.patch(f"/businesses/{bid}/orders/{cancelled}", json={"status": "cancelled"}, headers=OWNER)

    s = client.get(f"/businesses/{bid}/stats", params={"tz": "America/Chicago"}, headers=OWNER).json()
    assert (s["today_sales_cents"], s["today_orders"], s["to_fulfil"]) == (2000, 1, 1)  # cancelled doesn't count
    assert len(s["last_7_days"]) == 7 and s["last_7_days"][-1]["sales_cents"] == 2000
    assert [(i["name"], i["variant_label"], i["stock"]) for i in s["low_stock"]] == [("Dress", "S", 1), ("Hat", None, 5)]
    assert (s["customers"], s["newest_customers"][0]["name"]) == (1, "Kim")

    assert client.get(f"/businesses/{bid}/stats", params={"tz": "Mars/Base"}, headers=OWNER).status_code == 422
    assert client.get(f"/businesses/{bid}/stats", headers=OTHER).status_code == 404
