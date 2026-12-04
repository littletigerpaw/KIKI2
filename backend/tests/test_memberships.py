"""Memberships: plans, joining (test mode and Stripe, faked), limits, cancelling and resuming."""

import time

import pytest
from fastapi.testclient import TestClient

from app import payments, stripe_pay
from tests.conftest import auth

OWNER = auth("owner@gym.com")
COACH = auth("coach@gym.com")
HOST = {"host": "gym.kiki.localhost"}
UNLIMITED = {"name": "Unlimited", "perks": ["All classes", " ", "All classes", "Towel service"], "price_cents": 9900, "interval": "month"}


@pytest.fixture
def gym(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Iron Gym", "slug": "gym", "industry": "services"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.put(f"{url}/modules", json={"enabled": ["memberships"]}, headers=OWNER)
    client.post(f"{url}/members", json={"email": "coach@gym.com", "role": "staff"}, headers=OWNER)
    plan = client.post(f"{url}/member-plans", json=UNLIMITED, headers=OWNER)
    assert plan.status_code == 201, plan.text
    return {"id": bid, "url": url, "plan": plan.json()}


def join(client: TestClient, gym: dict, email: str = "kim@mail.com", plan_id: str | None = None):
    return client.post(f"/shop/member-plans/{plan_id or gym['plan']['id']}/join", params=HOST, json={"name": "Kim Lee", "email": email})


def test_plans_are_checked_and_shown(client: TestClient, gym: dict) -> None:
    assert gym["plan"]["perks"] == ["All classes", "Towel service"]
    url = f"{gym['url']}/member-plans"
    assert client.post(url, json={**UNLIMITED, "price_cents": 10}, headers=OWNER).status_code == 422
    assert client.post(url, json={**UNLIMITED, "interval": "week"}, headers=OWNER).status_code == 422
    assert client.post(url, json=UNLIMITED, headers=COACH).status_code == 403
    client.post(url, json={**UNLIMITED, "name": "Hidden", "active": False}, headers=OWNER)
    assert [p["name"] for p in client.get("/shop/member-plans", params=HOST).json()] == ["Unlimited"]


def test_joining_in_test_mode_cancelling_and_resuming(client: TestClient, gym: dict) -> None:
    joined = join(client, gym).json()
    assert joined["checkout_url"] is None  # test mode: a member straight away
    page = client.get(f"/shop/members/{joined['member_id']}", params={**HOST, "key": joined["access_key"]}).json()
    assert (page["status"], page["number"], page["plan_name"], page["price_cents"]) == ("test", 1001, "Unlimited", 9900)
    assert client.get(f"/shop/members/{joined['member_id']}", params={**HOST, "key": "wrong"}).status_code == 404
    assert join(client, gym).status_code == 409  # already a member on this plan

    keyed = {**HOST, "key": joined["access_key"]}
    assert client.post(f"/shop/members/{joined['member_id']}/cancel", params=keyed).json()["cancel_at_period_end"] is True
    assert client.post(f"/shop/members/{joined['member_id']}/resume", params=keyed).json()["cancel_at_period_end"] is False

    team = client.get(f"{gym['url']}/memberships", headers=COACH).json()
    assert (team["active"], team["monthly_revenue_cents"], team["members"][0]["plan_name"]) == (1, 9900, "Unlimited")
    assert client.post(f"{gym['url']}/memberships/{joined['member_id']}/cancel", json={"now": True}, headers=COACH).status_code == 403
    ended = client.post(f"{gym['url']}/memberships/{joined['member_id']}/cancel", json={"now": True}, headers=OWNER).json()
    assert ended["status"] == "canceled" and ended["ended_at"]
    assert client.get(f"{gym['url']}/memberships", headers=OWNER).json()["active"] == 0
    assert len(client.get(f"{gym['url']}/memberships", params={"show": "all"}, headers=OWNER).json()["members"]) == 1
    assert client.delete(f"{gym['url']}/member-plans/{gym['plan']['id']}", headers=OWNER).status_code == 409  # people joined


def test_full_plans_and_the_module(client: TestClient, gym: dict) -> None:
    small = client.post(f"{gym['url']}/member-plans", json={**UNLIMITED, "name": "Founders", "max_members": 1}, headers=OWNER).json()
    assert join(client, gym, plan_id=small["id"]).status_code == 200
    assert join(client, gym, "leo@mail.com", plan_id=small["id"]).status_code == 409
    assert {p["name"]: p["full"] for p in client.get("/shop/member-plans", params=HOST).json()}["Founders"] is True
    client.put(f"{gym['url']}/modules", json={"enabled": []}, headers=OWNER)
    assert client.get("/shop/member-plans", params=HOST).status_code == 404


def test_joining_with_stripe(client: TestClient, gym: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    subs: dict[str, dict] = {}
    asked: dict = {}
    end = int(time.time()) + 30 * 86400
    monkeypatch.setattr(stripe_pay, "enabled", lambda: True)
    monkeypatch.setattr(stripe_pay, "create_account", lambda email, name: "acct_gym")
    monkeypatch.setattr(stripe_pay, "onboarding_link", lambda a, r, ret: "https://connect.stripe.com/x")
    monkeypatch.setattr(stripe_pay, "account_status", lambda a: stripe_pay.AccountStatus(True, 0))
    monkeypatch.setattr(stripe_pay, "member_price", lambda a, name, amount, interval: asked.setdefault("price", ("price_1", amount, interval))[0])

    def checkout(account, price, email, fee, success_url, cancel_url, metadata):  # noqa: ANN001, ANN202
        asked.update(account=account, fee=fee, meta=metadata, success=success_url)
        return "cs_1", "https://checkout.stripe.com/cs_1"

    def sub(status: str = "active", cancel: bool = False) -> dict:
        return {"id": "sub_1", "status": status, "cancel_at_period_end": cancel, "start_date": int(time.time()), "items": {"data": [{"current_period_end": end}]}}

    monkeypatch.setattr(stripe_pay, "member_checkout", checkout)
    monkeypatch.setattr(stripe_pay, "member_checkout_result", lambda a, cid: ("complete", "sub_1", "cus_1"))
    monkeypatch.setattr(stripe_pay, "member_subscription", lambda a, sid: subs.setdefault(sid, sub()))
    monkeypatch.setattr(stripe_pay, "member_set_cancel", lambda a, sid, at_end: subs.__setitem__(sid, sub(cancel=at_end)) or subs[sid])
    payments._ready.clear()
    client.post(f"{gym['url']}/payments/setup", headers=OWNER)

    joined = join(client, gym).json()
    assert joined["checkout_url"] == "https://checkout.stripe.com/cs_1"
    assert asked["account"] == "acct_gym" and asked["fee"] == 2.0 and asked["price"] == ("price_1", 9900, "month")
    assert asked["meta"]["kiki_member"] == joined["member_id"] and joined["access_key"] in asked["success"]
    # Not a member until Stripe confirms; the team doesn't see pending sign-ups.
    page = client.get(f"/shop/members/{joined['member_id']}", params={**HOST, "key": joined["access_key"]}).json()
    assert page["status"] == "active" and page["renews_at"]  # back from Checkout: synced from Stripe
    assert client.get(f"{gym['url']}/memberships", headers=OWNER).json()["active"] == 1
    cancelled = client.post(f"/shop/members/{joined['member_id']}/cancel", params={**HOST, "key": joined["access_key"]}).json()
    assert cancelled["cancel_at_period_end"] is True and subs["sub_1"]["cancel_at_period_end"] is True
