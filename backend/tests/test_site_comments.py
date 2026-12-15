"""Studio comments: the team pins notes to blocks, replies, resolves; only the writer or an owner/admin deletes;
other businesses and bookkeepers see nothing; comments never reach the public site."""

import json

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@comments.com")
STAFF = auth("staff@comments.com")
BOOKS = auth("books@comments.com")
OTHER = auth("other@elsewhere.com")


def test_site_comments(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Comment Shop", "slug": "commentshop", "industry": "retail"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "staff@comments.com", "role": "staff"}, headers=OWNER)
    client.post(f"/businesses/{bid}/members", json={"email": "books@comments.com", "role": "bookkeeper"}, headers=OWNER)
    site = client.get(f"/businesses/{bid}/sites", headers=OWNER).json()[0]
    page = site["design"]["pages"][0]["id"]
    url = f"/businesses/{bid}/sites/{site['id']}/comments"

    first = client.post(url, json={"body": "  Make this photo brighter  ", "page_id": page, "node_id": "img_1"}, headers=OWNER)
    assert first.status_code == 201 and first.json()["body"] == "Make this photo brighter" and first.json()["author"] == "owner@comments.com"
    cid = first.json()["id"]
    assert client.post(url, json={"body": "No page"}, headers=OWNER).status_code == 422
    assert client.post(url, json={"body": "", "page_id": page}, headers=OWNER).status_code == 422

    # Staff reply; a reply to a reply joins the same thread, at the thread's place
    reply = client.post(url, json={"body": "On it", "parent_id": cid, "page_id": "ignored"}, headers=STAFF).json()
    assert reply["parent_id"] == cid and reply["page_id"] == page and reply["node_id"] == "img_1"
    deeper = client.post(url, json={"body": "Done", "parent_id": reply["id"]}, headers=OWNER).json()
    assert deeper["parent_id"] == cid

    # Resolve (threads only), and a new reply reopens it
    assert client.patch(f"{url}/{reply['id']}", json={"resolved": True}, headers=OWNER).status_code == 422
    done = client.patch(f"{url}/{cid}", json={"resolved": True}, headers=STAFF).json()
    assert done["resolved_by"] == "staff@comments.com" and done["resolved_at"]
    client.post(url, json={"body": "One more thing", "parent_id": cid}, headers=OWNER)
    listed = client.get(url, headers=STAFF).json()
    assert len(listed) == 4 and next(c for c in listed if c["id"] == cid)["resolved_at"] is None

    # Deleting: the writer or an owner/admin; deleting a thread takes its replies
    assert client.delete(f"{url}/{cid}", headers=STAFF).status_code == 403
    assert client.delete(f"{url}/{reply['id']}", headers=STAFF).status_code == 204
    # Nobody outside sees or writes; bookkeepers only reach the books
    assert client.get(url, headers=OTHER).status_code == 404
    assert client.post(url, json={"body": "hi", "page_id": page}, headers=OTHER).status_code == 404
    assert client.get(url, headers=BOOKS).status_code == 403
    # Never on the public site
    client.post(f"/businesses/{bid}/sites/{site['id']}/publish", headers=OWNER)
    assert "photo brighter" not in json.dumps(client.get("/public/site", params={"host": "commentshop.kiki.localhost"}).json())
    assert client.delete(f"{url}/{cid}", headers=OWNER).status_code == 204
    assert client.get(url, headers=OWNER).json() == []
