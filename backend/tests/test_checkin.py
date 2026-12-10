"""Front-desk check-in: find members by card scan, number, name or email; check them in."""

from fastapi.testclient import TestClient
from sqlalchemy import text

from tests.conftest import owner_engine
from tests.test_memberships import OWNER, gym, join  # noqa: F401 (fixture)


def test_check_in(client: TestClient, gym: dict) -> None:  # noqa: F811
    url = f"{gym['url']}/check-in"
    kim = join(client, gym).json()
    number = client.get(f"/shop/members/{kim['member_id']}", params={"host": "gym.kiki.localhost", "key": kim["access_key"]}).json()["number"]

    for q in (f"KIKI-M-{number}", str(number), f"#{number}", "kim lee", "KIM@mail"):
        found = client.get(f"{url}/find", params={"q": q}, headers=OWNER).json()
        assert [m["id"] for m in found] == [kim["member_id"]], q
    state = found[0]
    assert state["ok"] and state["problem"] is None and state["visits_this_month"] == 0 and not state["checked_in_today"]

    done = client.post(url, json={"member_id": kim["member_id"]}, headers=OWNER).json()
    assert done["visits_this_month"] == 1 and done["checked_in_today"]
    today = client.get(f"{url}/today", headers=OWNER).json()
    assert [v["member"]["name"] for v in today] == ["Kim Lee"]

    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE members SET status = 'past_due' WHERE id = :id"), {"id": kim["member_id"]})
    blocked = client.post(url, json={"member_id": kim["member_id"]}, headers=OWNER)
    assert blocked.status_code == 409 and "payment" in blocked.json()["detail"]
    let_in = client.post(url, json={"member_id": kim["member_id"], "override": True}, headers=OWNER).json()
    assert let_in["visits_this_month"] == 2 and not let_in["ok"]
    assert client.get(f"{url}/today", headers=OWNER).json()[0]["override"] is True
