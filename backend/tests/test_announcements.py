"""KIKI's announcements to owners: audiences, test sends, news unsubscribes, service notices for everyone."""

from fastapi.testclient import TestClient

from app.emails import clear_outbox, read_outbox
from tests.conftest import auth
from tests.test_admin import ADMIN as KIKI
from tests.test_classes import OWNER, studio  # noqa: F401 (fixture)

NEWS = {"kind": "news", "subject": "New: loyalty rewards", "body": "Reward your regulars.\n\nTurn it on in Loyalty."}


def test_audiences_unsubscribe_and_service_notices(client: TestClient, studio: dict) -> None:  # noqa: F811
    client.post("/businesses", json={"name": "Corner Café", "slug": "corner", "industry": "restaurant"}, headers=auth("cook@corner.com"))
    client.post(f"/businesses/{studio['id']}/members", json={"email": "manager@zen.com", "role": "admin"}, headers=OWNER)

    reach = client.post("/admin/announcements/preview", json={}, headers=KIKI).json()
    assert reach == {"businesses": 2, "people": 3, "skipped": 0}  # owners and admins, not staff
    assert client.post("/admin/announcements/preview", json={"industries": ["restaurant"]}, headers=KIKI).json()["people"] == 1
    assert client.post("/admin/announcements/preview", json={"billing": "paying"}, headers=KIKI).json()["businesses"] == 0

    clear_outbox()
    assert client.post("/admin/announcements/test", json=NEWS, headers=KIKI).json()["sent_to"] == "admin@kiki.dev"
    assert read_outbox()[0]["subject"] == "[Test] New: loyalty rewards"

    clear_outbox()
    sent = client.post("/admin/announcements", json=NEWS, headers=KIKI)
    assert sent.status_code == 201 and sent.json()["recipients"] == 3
    mails = read_outbox()
    assert sorted(m["to"][0] for m in mails) == ["ana@zen.com", "cook@corner.com", "manager@zen.com"]
    link = next(m for m in mails if m["to"] == ["cook@corner.com"])["text"].split("Unsubscribe from KIKI news: ")[1].strip()
    token = link.rsplit("/", 1)[1]
    assert client.get(f"/kiki-news/{token}").json() == {"email": "co••@corner.com", "subscribed": True}
    assert client.post(f"/kiki-news/{token}").json()["subscribed"] is False
    assert client.post("/admin/announcements/preview", params={"kind": "news"}, json={}, headers=KIKI).json() == {"businesses": 2, "people": 2, "skipped": 1}

    clear_outbox()
    notice = {"kind": "service", "subject": "Planned maintenance Sunday", "body": "KIKI will be down 2-3am."}
    assert client.post("/admin/announcements", json=notice, headers=KIKI).json()["recipients"] == 3  # service notices reach everyone
    assert all("Unsubscribe" not in m["text"] for m in read_outbox())
    assert [a["subject"] for a in client.get("/admin/announcements", headers=KIKI).json()] == ["Planned maintenance Sunday", "New: loyalty rewards"]
    assert client.post("/admin/announcements", json=notice, headers=OWNER).status_code == 404
    assert client.get("/kiki-news/nope").status_code == 404
