"""Studio live editing: sign in first (owners and admins of that business only), changes and whereabouts go to
the others in the same site, people joining and leaving are announced."""

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from tests.conftest import auth

OWNER = auth("owner@live.com")["Authorization"]


def test_live_editing(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Live Shop", "slug": "liveshop", "industry": "retail"}, headers=auth("owner@live.com")).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "admin@live.com", "role": "admin"}, headers=auth("owner@live.com"))
    client.post(f"/businesses/{bid}/members", json={"email": "staff@live.com", "role": "staff"}, headers=auth("owner@live.com"))
    site = client.get(f"/businesses/{bid}/sites", headers=auth("owner@live.com")).json()[0]["id"]
    url = f"/businesses/{bid}/sites/{site}/live"

    with client.websocket_connect(url) as a:
        a.send_json({"type": "auth", "token": OWNER})
        hello = a.receive_json()
        assert hello["type"] == "welcome" and hello["people"] == [] and hello["you"]["email"] == "owner@live.com"
        with client.websocket_connect(url) as b:
            b.send_json({"type": "auth", "token": auth("admin@live.com")["Authorization"]})
            assert [p["email"] for p in b.receive_json()["people"]] == ["owner@live.com"]
            joined = a.receive_json()
            assert joined["type"] == "joined" and joined["person"]["email"] == "admin@live.com" and joined["person"]["color"] != hello["you"]["color"]
            b.send_json({"type": "patch", "patch": {"nodes": {"h1": None}}})
            got = a.receive_json()
            assert got["type"] == "patch" and got["patch"] == {"nodes": {"h1": None}} and got["from"] == joined["person"]["id"]
            a.send_json({"type": "where", "where": {"pageId": "p1", "selectedId": "n9", "evil": "x"}})
            w = b.receive_json()
            assert w["type"] == "where" and w["person"]["pageId"] == "p1" and "evil" not in w["person"]
        left = a.receive_json()
        assert left["type"] == "left"

    # Staff, strangers and no sign-in are turned away
    for token in [auth("staff@live.com")["Authorization"], auth("stranger@else.com")["Authorization"], "nonsense"]:
        with client.websocket_connect(url) as c:
            c.send_json({"type": "auth", "token": token})
            with pytest.raises(WebSocketDisconnect) as e:
                c.receive_json()
            assert e.value.code == 4401
