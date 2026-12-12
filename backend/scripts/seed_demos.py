"""Demo businesses for the newer industries and tools, with real-looking activity, for local demos.

    cd backend && uv run python scripts/seed_demos.py

Runs through the real API (so everything is validated the same way as in the app) using local dev sign-in.
Safe to re-run: businesses that already exist are skipped. Owner: demo123321@example.com; the manager
(manager@example.com, admin) and employee (sam@example.com) are added to each; the demo customer
kim@example.com gets bookings, tickets and lesson notes.
"""

import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402

OWNER_EMAIL = "demo123321@example.com"
OWNER = {"Authorization": f"Bearer dev:{OWNER_EMAIL}"}
KIM_EMAIL = "kim@example.com"
KIM = {"Authorization": f"Bearer dev-customer:{KIM_EMAIL}"}
TEAM = [("manager@example.com", "admin"), ("sam@example.com", "staff")]

c = TestClient(app, client=("127.0.0.1", 50000))  # counts as your own computer for the firewall


def ok(res, what: str):
    if res.status_code >= 400:
        print(f"    ! {what}: {res.status_code} {res.text[:200]}")
        return None
    return res.json() if res.content else {}


def host(slug: str) -> dict:
    return {"host": f"{slug}.kiki.localhost"}


def kim(slug: str, name: str = "Kim Lee") -> None:
    """Kim's customer account at this store (so she can sign in and see everything)."""
    res = c.post("/shop/account", params=host(slug), headers=KIM, json={"display_name": name, "news_ok": False})
    if res.status_code not in (201, 409):
        print(f"    ! Kim's account: {res.status_code} {res.text[:200]}")


def service(slug: str, name: str) -> dict | None:
    found = next((s for s in c.get("/shop/services", params=host(slug)).json() if s["name"] == name), None)
    if not found:
        print(f"    ! no service called {name}")
    return found


def slot(slug: str, svc: dict, day: int = 1, pick: int = 0) -> str | None:
    days = c.get(f"/shop/services/{svc['id']}/days", params=host(slug)).json()["days"]
    if len(days) <= day:
        return None
    slots = c.get(f"/shop/services/{svc['id']}/availability", params={**host(slug), "date": days[day]}).json()["slots"]
    return slots[min(pick, len(slots) - 1)]["start"] if slots else None


def book(slug: str, svc_name: str, day: int = 1, pick: int = 0, who: tuple[str, str] = ("Kim Lee", KIM_EMAIL), **extra) -> dict | None:
    svc = service(slug, svc_name)
    start = svc and slot(slug, svc, day, pick)
    if not start:
        print(f"    ! no open time for {svc_name}")
        return None
    headers = KIM if who[1] == KIM_EMAIL else {}
    made = ok(c.post("/shop/bookings", params=host(slug), headers=headers,
                     json={"service_id": svc["id"], "start": start, "name": who[0], "email": who[1], **extra}), f"book {svc_name}")
    if made:
        print(f"    booked {svc_name} for {who[0]}")
    return made


def next_weekday(weekday: int, weeks_ahead: int = 0) -> date:
    today = date.today()
    return today + timedelta(days=(weekday - today.weekday()) % 7 + 7 * weeks_ahead or 7)


def business(name: str, slug: str, industry: str, style: str | None = None) -> str | None:
    """Creates it (with the industry's starter content) and adds the team; None if it already exists."""
    mine = c.get("/me", headers=OWNER).json()
    for b in mine.get("businesses", []):
        if b.get("slug") == slug:
            print(f"= {name} already exists, skipping")
            return None
    body = {"name": name, "slug": slug, "industry": industry, **({"style": style} if style else {})}
    made = ok(c.post("/businesses", json=body, headers=OWNER), f"create {name}")
    if not made:
        return None
    bid = made["id"]
    print(f"+ {name} ({industry}{f' / {style}' if style else ''})  http://{slug}.kiki.localhost:3000")
    for email, role in TEAM:
        ok(c.post(f"/businesses/{bid}/members", json={"email": email, "role": role}, headers=OWNER), f"add {email}")
    kim(slug)
    return bid


def event_dates(bid: str, name: str) -> list[dict]:
    events = c.get(f"/businesses/{bid}/events", headers=OWNER).json()
    ev = next((e for e in events if e["name"] == name), None)
    return c.get(f"/businesses/{bid}/events/{ev['id']}/dates", headers=OWNER).json() if ev else []


def buy_tickets(slug: str, session_id: str, lines: list[tuple[str, int]], who: tuple[str, str] = ("Kim Lee", KIM_EMAIL)) -> None:
    body = {"session_id": session_id, "name": who[0], "email": who[1], "lines": [{"type": t, "quantity": q} for t, q in lines]}
    if ok(c.post("/shop/tickets", params=host(slug), headers=KIM if who[1] == KIM_EMAIL else {}, json=body), "buy tickets"):
        print(f"    {who[0]} bought {', '.join(f'{q} {t}' for t, q in lines)}")


# ---------- The demos ----------

def nightclub() -> None:
    slug = "midnight-social"
    bid = business("Midnight Social", slug, "nightlife", "nightclub")
    if not bid:
        return
    dates = event_dates(bid, "Friday Night")
    if not dates:
        return
    friday = dates[0]["id"]
    buy_tickets(slug, friday, [("VIP table", 1)])
    buy_tickets(slug, friday, [("General admission", 4)], ("Jordan Reyes", "jordan@example.com"))
    gl = ok(c.post(f"/businesses/{bid}/event-dates/{friday}/guest-lists", json={"name": "Free before 11", "capacity": 50, "max_plus": 2}, headers=OWNER), "guest list")
    if gl:
        join = f"/shop/guest-lists/{gl['id']}/join"
        ok(c.post(join, params=host(slug), json={"name": "Kim Lee", "email": KIM_EMAIL, "plus": 2}), "join list")
        ok(c.post(join, params=host(slug), json={"name": "Alex Moore", "email": "alex@example.com", "plus": 1}), "join list")
        ok(c.post(f"/businesses/{bid}/guest-lists/{gl['id']}/entries", json={"name": "DJ Nova +4", "plus": 4}, headers=OWNER), "door entry")
        print("    guest list 'Free before 11' with 3 groups")


def bar() -> None:
    slug = "copper-tap"
    bid = business("The Copper Tap", slug, "nightlife", "bar")
    if not bid:
        return
    dates = event_dates(bid, "Trivia Night")
    if dates:
        buy_tickets(slug, dates[0]["id"], [("Team entry", 1)])
    ok(c.put(f"/businesses/{bid}/venue-hire/settings", json={"enabled": True, "min_guests": 20, "max_guests": 150, "notice_days": 7}, headers=OWNER), "venue hire on")
    ask = {"name": "Dana Cruz", "email": "dana@example.com", "company": "Acme Co", "occasion": "corporate",
           "event_date": (date.today() + timedelta(days=30)).isoformat(), "start_time": "19:00", "hours": "4",
           "guests": 60, "budget_cents": 300000, "message": "Holiday party for the team. Can we have a DJ and a buffet?"}
    if ok(c.post("/shop/venue-hire", params=host(slug), json=ask), "venue hire request"):
        print("    private event enquiry from Dana Cruz (60 guests)")


def spa() -> None:
    slug = "serenity-spa"
    if not business("Serenity Day Spa", slug, "wellness"):
        return
    book(slug, "Swedish massage (60 min)", add_ons=["Hot stones", "Aromatherapy"])
    book(slug, "Signature facial", day=2, who=("Priya Shah", "priya@example.com"))


def pets() -> None:
    slug = "happy-paws"
    if not business("Happy Paws Grooming", slug, "pets"):
        return
    biscuit = {"name": "Biscuit", "details": {"species": "Dog", "breed": "Golden retriever", "size": "Large (50–90 lb)"}}
    first = book(slug, "Full groom", new_profile=biscuit)
    items = {i["name"]: i for i in c.get("/shop/rentals", params=host(slug)).json()}
    suite = items.get("Dog boarding (standard suite)")
    if suite:
        body = {"item_id": suite["id"], "start_date": next_weekday(4, 1).isoformat(), "length": 3, "name": "Kim Lee", "email": KIM_EMAIL}
        body |= {"profile_id": first["profile_id"]} if first and first.get("profile_id") else {"new_profile": biscuit}
        if ok(c.post("/shop/rentals", params=host(slug), headers=KIM, json=body), "boarding stay"):
            print("    Biscuit boarding for 3 nights")
    book(slug, "Bath & brush", day=2, who=("Leo Park", "leo@example.com"),
         new_profile={"name": "Mochi", "details": {"species": "Dog", "breed": "Shih tzu", "size": "Small (under 20 lb)"}})


def auto() -> None:
    slug = "precision-auto"
    bid = business("Precision Auto Care", slug, "auto")
    if not bid:
        return
    car = {"details": {"year": "2019", "make": "Honda", "model": "Civic", "plate": "KIM 219"}}
    b = book(slug, "Diagnostic check", day=0, new_profile=car) or book(slug, "Diagnostic check", day=1, new_profile=car)
    if b:
        url = f"/businesses/{bid}/bookings/{b['id']}/progress"
        for step, note in [("Checked in", None), ("Inspecting", "Running diagnostics on the check-engine light."),
                           ("Waiting for your approval", "Front brake pads are worn down to 2mm. Replace front pads and rotors for $289? Reply or call us to approve.")]:
            ok(c.post(url, json={"status": step, "note": note}, headers=OWNER), f"job step {step}")
        print("    Kim's Civic is 'Waiting for your approval' (tracking page live)")
    b2 = book(slug, "Oil change", day=1, who=("Marcus Lee", "marcus@example.com"), new_profile={"details": {"year": "2021", "make": "Toyota", "model": "RAV4"}})
    if b2:
        ok(c.post(f"/businesses/{bid}/bookings/{b2['id']}/progress", json={"status": "Ready for pickup", "note": "All done. Next oil change due at 45,000 miles."}, headers=OWNER), "ready")


def stays() -> None:
    slug = "sunny-side-inn"
    if not business("Sunny Side Inn", slug, "stays"):
        return
    items = {i["name"]: i for i in c.get("/shop/rentals", params=host(slug)).json()}
    for item, day, nights, who, guests in [("King suite", next_weekday(4, 1), 2, ("Kim Lee", KIM_EMAIL), 2),
                                            ("Garden cottage", next_weekday(3, 2), 3, ("The Garcia family", "garcia@example.com"), 4)]:
        if item not in items:
            continue
        body = {"item_id": items[item]["id"], "start_date": day.isoformat(), "length": nights, "name": who[0], "email": who[1], "guests": guests}
        if ok(c.post("/shop/rentals", params=host(slug), headers=KIM if who[1] == KIM_EMAIL else {}, json=body), f"stay {item}"):
            print(f"    {who[0]}: {item}, {nights} nights")


def cleaning() -> None:
    slug = "sparkle-clean"
    bid = business("Sparkle Home Cleaning", slug, "home_services", "cleaning")
    if not bid:
        return
    ok(c.put(f"/businesses/{bid}/service-area", json={"zips": ["78701", "78702", "78703", "78704", "78705"], "note": "central Austin"}, headers=OWNER), "service area")
    book(slug, "Deep clean", address="12 Oak St, Austin", zip="78701")
    book(slug, "Standard clean", day=2, who=("Sara Kim", "sara@example.com"), address="400 Lamar Blvd, Austin", zip="78703")


def tutoring() -> None:
    slug = "bright-minds"
    bid = business("Bright Minds Tutoring", slug, "education", "tutoring")
    if not bid:
        return
    # A term course: SAT prep every Tuesday for 8 weeks, enrol once.
    course = ok(c.post(f"/businesses/{bid}/events", headers=OWNER, json={
        "name": "SAT Prep Course (8 weeks)", "summary": "Strategy, practice tests and homework help, every Tuesday.", "description":
        "Eight weekly classes covering reading, writing and math, with two full practice tests. Small groups of up to 10.",
        "category": "class", "duration_minutes": 90, "venue_name": "Bright Minds", "venue_address": "200 Congress Ave, Austin", "online_url": None,
        "lineup": ["Ms. Rivera"], "min_age": None, "images": [], "ticket_types": [{"name": "Student", "price_cents": 48000, "capacity": None}],
        "max_per_order": 2, "cancel_hours": 72, "active": True, "course": True}), "course")
    if course:
        first = next_weekday(1, 1)
        classes = ok(c.post(f"/businesses/{bid}/events/{course['id']}/dates", headers=OWNER, json={
            "first_day": first.isoformat(), "last_day": (first + timedelta(weeks=7)).isoformat(), "weekdays": [1], "times": ["17:00"], "capacity": 10}), "course dates")
        if classes:
            buy_tickets(slug, classes[0]["id"], [("Student", 1)])
            buy_tickets(slug, classes[0]["id"], [("Student", 1)], ("Leo Park", "leo@example.com"))
            print(f"    SAT Prep: 8 Tuesdays from {first:%b %d}, 2 enrolled")
    mia = {"name": "Mia", "details": {}}
    lesson = book(slug, "Tutoring session (60 min)", new_profile=mia)
    if lesson:
        notes = f"/businesses/{bid}/progress"
        ok(c.post(notes, headers=OWNER, json={"booking_id": lesson["id"], "topic": "Fractions",
                                              "body": "Mia added fractions with unlike denominators on her own by the end. Great focus today!",
                                              "homework": "Worksheet 4, questions 1–10"}), "lesson note")
        ok(c.post(notes, headers=OWNER, json={"booking_id": lesson["id"], "topic": "Reading", "body": "Slows down on longer word problems; let's practise reading the question twice.",
                                              "homework": "Read for 20 minutes each night"}), "lesson note")
        ok(c.post(notes, headers=OWNER, json={"booking_id": lesson["id"], "body": "Ask mum about moving to Thursdays.", "shared": False}), "team note")
        print("    Mia's lesson with 2 shared notes and 1 team-only note")


def kids() -> None:
    slug = "jump-zone"
    if not business("Jump Zone Kids", slug, "kids"):
        return
    book(slug, "Birthday party package", day=3, guests=14, add_ons=["Pizza for the group", "Goody bags (per 10)"],
         new_profile={"name": "Leo", "details": {}}, notes="Leo is turning 7! Dinosaur theme please.")


def photography() -> None:
    slug = "golden-hour"
    if not business("Golden Hour Photography", slug, "creative"):
        return
    book(slug, "Portrait session (1 hour)", day=2)
    book(slug, "Free consultation", day=1, who=("Emma & Jake", "emma@example.com"), notes="Wedding next October, about 120 guests.")


def switch_on(bid: str, *modules: str) -> None:
    """Turns tools on, keeping the ones already on (the modules list replaces everything, so read it first)."""
    current = c.get(f"/businesses/{bid}", headers=OWNER).json().get("modules", [])
    on = {m["module"] for m in current if m["enabled"]}
    if not set(modules) <= on:
        ok(c.put(f"/businesses/{bid}/modules", json={"enabled": sorted(on | set(modules))}, headers=OWNER), "switch on " + ", ".join(modules))


def _placeholder(i: int) -> bytes:
    """A soft two-tone 'photo' for the demo (real uploads must be real images)."""
    import io

    from PIL import Image, ImageDraw
    palette = [((244, 162, 97), (231, 111, 81)), ((42, 157, 143), (38, 70, 83)), ((233, 196, 106), (244, 162, 97)),
               ((168, 218, 220), (69, 123, 157)), ((255, 205, 178), (229, 152, 155)), ((181, 131, 141), (109, 104, 117))]
    top, bottom = palette[i % len(palette)]
    img = Image.new("RGB", (1200, 800))
    draw = ImageDraw.Draw(img)
    for y in range(800):
        t = y / 799
        draw.line([(0, y), (1200, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom, strict=True)))
    draw.ellipse([420 + (i % 3) * 120, 180, 720 + (i % 3) * 120, 480], fill=tuple(min(255, v + 40) for v in top))
    out = io.BytesIO()
    img.save(out, "JPEG", quality=85)
    return out.getvalue()


def gallery() -> None:
    """A sent gallery for Kim at the photographer, with a few favourites hearted."""
    found = next((b for b in c.get("/me", headers=OWNER).json()["businesses"] if b["slug"] == "golden-hour"), None)
    if not found:
        return
    bid = found["id"]
    switch_on(bid, "galleries")
    if c.get(f"/businesses/{bid}/galleries", headers=OWNER).json():
        print("= Golden Hour already has a gallery")
        return
    g = ok(c.post(f"/businesses/{bid}/galleries", headers=OWNER, json={
        "title": "Kim's fall portraits", "client_name": "Kim Lee", "email": KIM_EMAIL, "max_picks": 5, "allow_download": True,
        "message": "Such a fun session at Zilker Park! Heart your 5 favourites and I'll give them the full edit."}), "gallery")
    if not g:
        return
    urls = []
    for i in range(12):
        up = c.post(f"/businesses/{bid}/uploads", headers=OWNER, files={"file": (f"photo{i}.jpg", _placeholder(i), "image/jpeg")})
        if up.status_code == 201:
            urls.append(up.json()["url"])
    ok(c.put(f"/businesses/{bid}/galleries/{g['id']}/photos", headers=OWNER, json=[{"url": u} for u in urls]), "gallery photos")
    sent = ok(c.post(f"/businesses/{bid}/galleries/{g['id']}/send", headers=OWNER), "send gallery")
    if sent:
        token = sent["link"].rsplit("/", 1)[1]
        ok(c.put(f"/shop/galleries/{token}/picks", params=host("golden-hour"), json={"picks": urls[1:4]}), "hearts")
        print(f"    gallery 'Kim's fall portraits': {len(urls)} photos, 3 hearted  {sent['link']}")


def design_requests() -> None:
    """Three design requests at Ink & Iron: new (with reference photos), invited to consult, deposit sent."""
    found = next((b for b in c.get("/me", headers=OWNER).json()["businesses"] if b["slug"] == "ink-and-iron"), None)
    if not found:
        return
    bid = found["id"]
    switch_on(bid, "requests", "invoices")
    if c.get(f"/businesses/{bid}/design-requests", headers=OWNER).json():
        print("= Ink & Iron already has design requests")
        return
    refs = []
    for i in (1, 4):
        up = c.post("/shop/uploads", params=host("ink-and-iron"), files={"file": (f"ref{i}.jpg", _placeholder(i), "image/jpeg")})
        if up.status_code == 201:
            refs.append(up.json()["url"])
    asks = [
        {"name": "Kim Lee", "email": KIM_EMAIL, "idea": "Fine-line peonies wrapping around my forearm with soft shading. Something delicate, not too dark.",
         "placement": "Inner forearm", "size": "Medium (palm-sized)", "color": "black_grey", "budget": "around $400", "photos": refs},
        {"name": "Marcus Lee", "email": "marcus@example.com", "idea": "A compass with my kids' birth coordinates around the edge.",
         "placement": "Upper back", "size": "Large (hand to forearm)", "color": "black_grey", "artist": "Mara"},
        {"name": "Jade Torres", "email": "jade@example.com", "idea": "Watercolor hummingbird with bright blues and pinks.",
         "placement": "Shoulder", "size": "Small (2–4 in)", "color": "color"},
    ]
    for a in asks:
        ok(c.post("/shop/design-requests", params=host("ink-and-iron"), json={**a, "of_age": True}), "design request")
    rows = {r["name"]: r for r in c.get(f"/businesses/{bid}/design-requests", headers=OWNER).json()}
    url = f"/businesses/{bid}/design-requests"
    if "Marcus Lee" in rows:
        ok(c.post(f"{url}/{rows['Marcus Lee']['id']}/consult", json={"message": "Great idea. Let's go over the layout together."}, headers=OWNER), "consult")
    if "Jade Torres" in rows:
        ok(c.post(f"{url}/{rows['Jade Torres']['id']}/deposit", json={"amount_cents": 10000, "estimate": "About 2 hours, roughly $300 in total."}, headers=OWNER), "deposit")
    print(f"    3 design requests (Kim's with {len(refs)} reference photos; Marcus invited to consult; Jade's $100 deposit sent)")


def tattoo() -> None:
    slug = "ink-and-iron"
    if not business("Ink & Iron Tattoo", slug, "tattoo"):
        return
    book(slug, "Free consultation", day=1, notes="Fine-line botanical piece on my forearm, about 4 inches.")
    book(slug, "Small tattoo (up to 2 hours)", day=4, who=("Riley Chen", "riley@example.com"))


if __name__ == "__main__":
    if get_settings().auth_mode != "dev":
        sys.exit("This only runs with local dev sign-in (AUTH_MODE=dev).")
    for make in (nightclub, bar, spa, pets, auto, stays, cleaning, tutoring, kids, photography, gallery, tattoo, design_requests):
        make()
    print("\nDone. Sign in as demo123321@example.com (owner), manager@example.com, sam@example.com or kim@example.com (customer).")
