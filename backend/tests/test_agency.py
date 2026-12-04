"""Travel agency: partner tours with affiliate links, click counting, commissions, credentials."""

from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from app.partners import tracked_link
from tests.conftest import auth

OWNER = auth("owner@agency.com")
AGENT = auth("agent@agency.com")
OTHER = auth("leo@other.com")
HOST = {"host": "agency.kiki.localhost"}
FH_LINK = "https://fareharbor.com/embeds/book/hawaiisnorkel/items/123456/?full-items=yes"
VIATOR_LINK = "https://www.viator.com/tours/Maui/Molokini-Snorkel/d671-5555P1"


@pytest.fixture
def agency(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Island Travel", "slug": "agency", "industry": "travel"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "agent@agency.com", "role": "staff"}, headers=OWNER)
    url = f"/businesses/{bid}"
    profile = {"iata_number": "12345678", "clia_number": "00012345", "seller_of_travel": [{"state": "HI", "number": "TAR-7654"}],
               "fareharbor_asn": "islandtravel", "viator_pid": "P00098765", "viator_mcid": "42383"}
    assert client.put(f"{url}/travel-profile", json=profile, headers=OWNER).status_code == 200
    fh = client.post(f"{url}/partner-tours", json={"provider": "fareharbor", "operator_name": "Hawaii Snorkel Co", "name": "Molokini snorkel",
                                                     "booking_url": FH_LINK, "price_from_cents": 12900, "commission_percent": 15}, headers=OWNER).json()
    vi = client.post(f"{url}/partner-tours", json={"provider": "viator", "operator_name": "Maui Sunrise Tours", "name": "Haleakala sunrise",
                                                     "booking_url": VIATOR_LINK, "commission_percent": 8}, headers=OWNER).json()
    return {"id": bid, "url": url, "fh": fh, "vi": vi}


def test_affiliate_ids_are_added_to_partner_links(agency: dict) -> None:
    fh = parse_qs(urlsplit(agency["fh"]["tracked_url"]).query)
    assert fh["asn"] == ["islandtravel"] and fh["full-items"] == ["yes"]
    vi = parse_qs(urlsplit(agency["vi"]["tracked_url"]).query)
    assert (vi["pid"], vi["mcid"], vi["medium"]) == (["P00098765"], ["42383"], ["link"])
    # An id already on the link is never replaced.
    assert "asn=someone" in tracked_link("fareharbor", "https://fareharbor.com/embeds/book/x/?asn=someone", {"fareharbor_asn": "me"})


def test_partner_links_and_profile_are_checked(client: TestClient, agency: dict) -> None:
    url = f"{agency['url']}/partner-tours"
    base = {"operator_name": "X", "name": "Y"}
    assert client.post(url, json={**base, "provider": "fareharbor", "booking_url": "https://evil.example/fareharbor.com"}, headers=OWNER).status_code == 422
    assert client.post(url, json={**base, "provider": "viator", "booking_url": "http://www.viator.com/tours/x"}, headers=OWNER).status_code == 422
    assert client.post(url, json={**base, "provider": "other", "booking_url": "javascript:alert(1)"}, headers=OWNER).status_code == 422
    assert client.post(url, json={**base, "provider": "other", "booking_url": "https://book.peek.com/s/abc"}, headers=OWNER).status_code == 201
    assert client.post(url, json={**base, "provider": "other", "booking_url": "https://x.com"}, headers=AGENT).status_code == 403
    bad = {"viator_pid": "12345", "seller_of_travel": [{"state": "Hawaii", "number": "1"}], "iata_number": "<b>"}
    for key, value in bad.items():
        assert client.put(f"{agency['url']}/travel-profile", json={key: value}, headers=OWNER).status_code == 422, key


def test_customers_see_partner_tours_and_clicks_are_counted(client: TestClient, agency: dict) -> None:
    shown = client.get("/shop/partner-tours", params=HOST).json()
    assert [(t["name"], t["provider_name"], t["operator_name"]) for t in shown] == [
        ("Molokini snorkel", "FareHarbor", "Hawaii Snorkel Co"), ("Haleakala sunrise", "Viator", "Maui Sunrise Tours")]
    assert "booking_url" not in shown[0]  # the raw link stays server-side
    # FareHarbor tours open in FareHarbor's overlay with the affiliate name; others go through /go.
    assert "asn=islandtravel" in shown[0]["lightframe_url"] and shown[1]["lightframe_url"] is None
    assert client.post(f"/shop/partner-tours/{agency['fh']['id']}/click", params=HOST).status_code == 204

    for _ in range(3):
        res = client.get(f"/shop/partner-tours/{agency['fh']['id']}/go", params=HOST, follow_redirects=False)
        assert res.status_code == 307 and "asn=islandtravel" in res.headers["location"]
    listed = {t["name"]: t for t in client.get(f"{agency['url']}/partner-tours", headers=AGENT).json()}
    assert listed["Molokini snorkel"]["clicks"] == 4  # 1 overlay click + 3 redirects

    assert client.get("/public/business", params=HOST).json()["credentials"] == [
        "IATA 12345678", "CLIA 00012345", "Seller of Travel (HI) #TAR-7654"]


def test_commission_log(client: TestClient, agency: dict) -> None:
    url = f"{agency['url']}/partner-bookings"
    auto = client.post(url, json={"partner_tour_id": agency["fh"]["id"], "gross_cents": 25800, "travelers": 2, "reference": "FH-991"}, headers=AGENT).json()
    assert auto["commission_cents"] == 3870 and auto["operator_name"] == "Hawaii Snorkel Co"  # 15% of $258.00
    assert client.post(url, json={"gross_cents": 1000}, headers=AGENT).status_code == 422  # which tour?
    client.post(url, json={"tour_name": "Luau", "operator_name": "Old Lahaina", "gross_cents": 30000, "commission_cents": 3000}, headers=AGENT)

    summary = client.get(url, headers=AGENT).json()
    assert (summary["pending_cents"], summary["paid_cents"]) == (6870, 0)
    paid = {"partner_tour_id": agency["fh"]["id"], "gross_cents": 25800, "status": "paid"}
    assert client.put(f"{url}/{auto['id']}", json=paid, headers=AGENT).status_code == 403  # money: owners/admins
    client.put(f"{url}/{auto['id']}", json=paid, headers=OWNER)
    assert client.get(url, headers=OWNER).json()["paid_cents"] == 3870
    assert client.get(f"{agency['url']}/partner-tours", headers=OWNER).json()[0]["commission_cents"] == 3870


def test_agencies_stay_apart(client: TestClient, agency: dict) -> None:
    client.post("/businesses", json={"name": "Other", "slug": "other", "industry": "travel"}, headers=OTHER)
    assert client.get(f"/shop/partner-tours/{agency['fh']['id']}/go", params={"host": "other.kiki.localhost"}, follow_redirects=False).status_code == 404
    assert client.get(f"{agency['url']}/partner-bookings", headers=OTHER).status_code == 404
    assert client.get(f"{agency['url']}/travel-profile", headers=OTHER).status_code == 404


def test_only_fareharbor_booking_links_open_in_the_overlay(agency: dict) -> None:
    from app.partners import lightframe_url

    assert lightframe_url("fareharbor", "https://fareharbor.com/embeds/book/x/items/1/", {}) == "https://fareharbor.com/embeds/book/x/items/1/"
    assert lightframe_url("fareharbor", "https://fareharbor.com/x/", {}) is None  # not a booking link
    assert lightframe_url("viator", "https://www.viator.com/tours/x", {}) is None
