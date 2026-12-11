"""Customer profiles: the pet, vehicle, child or student a booking is for.

Each business uses at most one kind (pet care: pets; auto: vehicles; kids: children; lessons: students),
set in businesses.module_rules["profiles"]. Profiles belong to a customer's email at that business, so
returning customers just pick theirs when booking; the team sees them on the schedule and the customer book."""

from datetime import date

from fastapi import HTTPException, status

from app.models import Business

# The fields each kind asks for: (id, label, type, options). Types: text, long_text, date, number, choice.
KINDS: dict[str, dict] = {
    "pet": {
        "label": "Pet", "plural": "Pets", "name_label": "Pet's name",
        "fields": [
            ("species", "Species", "choice", ["Dog", "Cat", "Rabbit", "Bird", "Other"]),
            ("breed", "Breed", "text", []),
            ("size", "Size", "choice", ["Small (under 20 lb)", "Medium (20–50 lb)", "Large (50–90 lb)", "Extra large (90+ lb)"]),
            ("birthday", "Birthday", "date", []),
            ("vaccines_due", "Vaccinations due", "date", []),
            ("notes", "Anything we should know (behavior, health)", "long_text", []),
        ],
    },
    "vehicle": {
        "label": "Vehicle", "plural": "Vehicles", "name_label": "Nickname (optional, e.g. Work truck)",
        "fields": [
            ("year", "Year", "number", []),
            ("make", "Make", "text", []),
            ("model", "Model", "text", []),
            ("color", "Color", "text", []),
            ("plate", "License plate", "text", []),
            ("vin", "VIN", "text", []),
            ("mileage", "Mileage", "number", []),
            ("notes", "Notes", "long_text", []),
        ],
    },
    "child": {
        "label": "Child", "plural": "Children", "name_label": "Child's name",
        "fields": [
            ("birthday", "Birthday", "date", []),
            ("allergies", "Allergies or medical needs", "text", []),
            ("notes", "Anything we should know", "long_text", []),
        ],
    },
    "student": {
        "label": "Student", "plural": "Students", "name_label": "Student's name",
        "fields": [
            ("level", "Level or grade", "text", []),
            ("birthday", "Birthday", "date", []),
            ("goals", "Goals", "long_text", []),
            ("notes", "Notes", "long_text", []),
        ],
    },
}
DEFAULT_KIND = {"pets": "pet", "auto": "vehicle", "kids": "child", "education": "student"}


def settings(business: Business) -> dict:
    """{"kind": pet|vehicle|child|student|None, "required": bool}. On by default for the industries that need it."""
    raw = (business.module_rules or {}).get("profiles")
    if raw is None:
        kind = DEFAULT_KIND.get(business.industry)
        return {"kind": kind, "required": kind is not None}
    return {"kind": raw.get("kind"), "required": bool(raw.get("required")) and raw.get("kind") is not None}


def save_settings(business: Business, kind: str | None, required: bool) -> None:
    business.module_rules = {**(business.module_rules or {}), "profiles": {"kind": kind, "required": required and kind is not None}}


def clean(kind: str, name: str, details: dict) -> tuple[str, dict]:
    """Checks and tidies what was entered. Vehicles are named after year/make/model when no nickname is given."""
    spec = KINDS[kind]
    out: dict = {}
    for fid, label, ftype, options in spec["fields"]:
        value = details.get(fid)
        if value in (None, ""):
            continue
        if ftype == "date":
            try:
                value = date.fromisoformat(str(value)).isoformat()
            except ValueError:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Check the date for {label}") from None
        elif ftype == "number":
            try:
                value = int(str(value).replace(",", "").strip())
            except ValueError:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{label} should be a number") from None
        elif ftype == "choice":
            if value not in options:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Choose an option for {label}")
        else:
            value = str(value).strip()[: 2000 if ftype == "long_text" else 200]
        out[fid] = value
    name = (name or "").strip()
    if kind == "vehicle" and not name:
        name = " ".join(str(out[k]) for k in ("year", "make", "model") if out.get(k)).strip()
    if not name:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Enter the {spec['name_label'].lower()}" if kind != "vehicle" else "Enter the vehicle's year, make and model")
    return name[:120], out


def _age(born: str) -> int | None:
    try:
        d = date.fromisoformat(born)
    except ValueError:
        return None
    t = date.today()
    return t.year - d.year - ((t.month, t.day) < (d.month, d.day))


def summary(kind: str, name: str, details: dict) -> str:
    """One line for the schedule, e.g. "Buddy · Golden retriever · Large · vaccines due Mar 3, 2027"."""
    d = details or {}
    parts = [name]
    if kind == "pet":
        parts += [d.get("breed") or d.get("species"), (d.get("size") or "").split(" (")[0] or None]
        if d.get("vaccines_due"):
            due = date.fromisoformat(d["vaccines_due"])
            parts.append(("⚠️ vaccines overdue " if due < date.today() else "vaccines due ") + due.strftime("%b %-d, %Y"))
    elif kind == "vehicle":
        car = " ".join(str(d[k]) for k in ("year", "make", "model") if d.get(k))
        parts += [car if car != name else None, d.get("color"), d.get("plate")]
    elif kind in ("child", "student"):
        age = _age(d["birthday"]) if d.get("birthday") else None
        parts += [f"age {age}" if age is not None else None, d.get("level")]
        if d.get("allergies"):
            parts.append(f"⚠️ {d['allergies']}")
    return " · ".join(p for p in parts if p)
