"""KIKI plans: catalog, choosing a plan (Stripe Checkout, faked), syncing, and per-plan sales fees."""

import time

import pytest
from fastapi.testclient import TestClient

from app import billing, stripe_pay
from tests.conftest import auth

OWNER = auth("owner@plan.com")
ADMIN = auth("admin@plan.com")


@pytest.fixture
def biz(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setattr(stripe_pay, "enabled", lambda: True)
    bid = client.post("/businesses", json={"name": "Plan Co", "slug": "planco", "industry": "retail"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "admin@plan.com", "role": "admin"}, headers=OWNER)
    return bid


def _sub(plan: str, interval: str, status: str = "trialing") -> dict:
    end = int(time.time()) + 14 * 86400
    return {"id": "sub_1", "status": status, "trial_end": end if status == "trialing" else None, "cancel_at_period_end": False,
            "items": {"data": [{"price": {"lookup_key": f"kiki_{billing.VERSION}_plan_{plan}_{interval}"}, "current_period_end": end}]}}


def test_catalog_and_premium_includes_design(client: TestClient) -> None:
    cat = client.get("/billing/plans").json()
    assert [p["key"] for p in cat["plans"]] == ["starter", "growth", "pro", "premium"]
    assert [d["key"] for d in cat["designs"]] == ["studio", "quick", "custom"] and cat["trial_days"] == 14
    assert [d["price_cents"] for d in cat["designs"]] == [10000, 30000, 200000]  # Studio $100, quick-start $300, custom $2,000 (one-time)
    assert billing.design_cost("growth", "custom") == 200000 and billing.design_cost("growth", "quick") == 30000
    assert billing.design_cost("premium", "custom") == 0 and billing.design_cost("premium", "studio") == 0
    assert billing.plan_from_price(f"kiki_{billing.VERSION}_plan_pro_year") == ("pro", "year")
    assert billing.plan_from_price("something_else") is None


def test_choosing_a_plan(client: TestClient, biz: str, monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[tuple] = []
    monkeypatch.setattr(billing, "checkout_url", lambda b, email, plan, interval, design, back: asked.append((plan, interval, design, back)) or "https://checkout.stripe.com/x")
    st = client.get(f"/businesses/{biz}/billing", headers=ADMIN).json()
    assert (st["status"], st["trial_available"], st["can_manage"], st["fee_percent"]) == ("none", True, False, 2.0)
    body = {"plan": "growth", "interval": "year", "design": "quick"}
    assert client.post(f"/businesses/{biz}/billing/checkout", json=body, headers=ADMIN).status_code == 403  # owners only
    assert client.post(f"/businesses/{biz}/billing/checkout", json={**body, "plan": "gold"}, headers=OWNER).status_code == 422
    assert client.post(f"/businesses/{biz}/billing/checkout", json=body, headers=OWNER).json()["url"].startswith("https://checkout.stripe.com/")
    assert asked[0][:3] == ("growth", "year", "quick") and asked[0][3].endswith(f"/dashboard/{biz}/billing")
    assert client.post(f"/businesses/{biz}/billing/portal", headers=OWNER).status_code == 409  # no plan yet


def test_subscription_sync_sets_plan_and_sales_fee(client: TestClient, biz: str, monkeypatch: pytest.MonkeyPatch) -> None:
    class Session:
        metadata = {"kiki_business": biz, "plan": "growth", "design": "quick"}
        status, mode, subscription = "complete", "subscription", "sub_1"

    class Client:
        class v1:  # noqa: N801
            class checkout:  # noqa: N801
                class sessions:  # noqa: N801
                    retrieve = staticmethod(lambda sid: Session)

            class subscriptions:  # noqa: N801
                retrieve = staticmethod(lambda sid: _sub("growth", "year"))

    monkeypatch.setattr(stripe_pay, "_client", lambda: Client)
    st = client.get(f"/businesses/{biz}/billing", params={"checkout": "cs_test_1"}, headers=OWNER).json()
    assert (st["plan"], st["status"], st["interval"], st["fee_percent"]) == ("growth", "trialing", "year", 1.0)
    assert (st["design_choice"], st["design_status"], st["trial_available"]) == ("quick", "paid", False)
    assert st["studio_access"]  # a KIKI design includes Studio
    assert st["trial_ends_at"] is not None

    # Someone else's checkout can't be claimed.
    Session.metadata = {"kiki_business": "another", "plan": "premium", "design": "custom"}
    assert client.get(f"/businesses/{biz}/billing", params={"checkout": "cs_test_2"}, headers=OWNER).json()["plan"] == "growth"


def test_webhook_needs_a_secret(client: TestClient) -> None:
    assert client.post("/stripe/webhook", content=b"{}").status_code == 404  # not configured


def test_studio_fee_waits_for_launch(client: TestClient, biz: str, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.config import get_settings
    from app.models import Business

    b = Business(plan="growth", studio_access=False)
    assert billing.design_cost("growth", "studio", b) == 0  # Studio hasn't launched: no charge
    assert not client.get(f"/businesses/{biz}/billing", headers=OWNER).json()["studio_live"]
    monkeypatch.setattr(get_settings(), "studio_live", True)
    assert billing.design_cost("growth", "studio", b) == 10000
    b.studio_access = True
    assert billing.design_cost("growth", "studio", b) == 0  # paid once, never again
    assert billing.has_studio(Business(plan="premium", studio_access=False))
