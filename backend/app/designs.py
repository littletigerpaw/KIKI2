"""Site designs: the KIKI Studio document format (JSON), seen from the back end.

The full format is defined in TypeScript (packages/studio-schema, coming in milestone 3).
Here the API checks the outer shape and the size, so broken or huge designs are rejected
before they are stored. The Studio validates every detail.
"""

import json
import uuid
from typing import Any

from fastapi import HTTPException, status

from app.config import get_settings


# The line under the business's name on a new site, by industry (they change it in Studio).
TAGLINES: dict[str, str] = {
    "retail": "New arrivals every week. Shop online or visit us in store.",
    "beauty": "Look and feel your best. Book your next appointment online.",
    "fitness": "Classes for every level. Find a class and book your spot.",
    "restaurant": "Fresh food made with care. Order online or reserve a table.",
    "nightlife": "Great nights, every week. Get your tickets before they sell out.",
    "wellness": "Slow down and feel better. Book your treatment online.",
    "pets": "Happy, healthy pets. Book grooming and daycare online.",
    "home_services": "Reliable work, fair prices. Book a visit or ask for a free estimate.",
    "education": "Learn something new with patient, expert teachers.",
    "auto": "Honest service for your car. Book online in a minute.",
    "stays": "Your home away from home. Check availability and book direct.",
    "creative": "Photos you'll treasure. Book your session online.",
    "tattoo": "Custom work by experienced artists. Book a free consultation.",
    "kids": "Play, learn and celebrate. Book a party or drop in to play.",
    "real_estate": "Find your next home with a local expert.",
    "travel": "Unforgettable trips with local guides. Book your adventure.",
    "services": "Book online in a minute. We look forward to seeing you.",
}


def starter_design(business_name: str, industry: str = "other") -> dict[str, Any]:
    """A simple one-page site, so every new business has something to publish right away."""
    root, title, intro = (f"{kind}_{uuid.uuid4().hex[:8]}" for kind in ("container", "heading", "text"))
    return {
        "version": 1,
        "id": f"doc_{uuid.uuid4().hex[:8]}",
        "name": business_name,
        "theme": {"primaryColor": "#4f46e5", "fontFamily": "system-ui, sans-serif"},
        "targets": {"web": True, "desktop": True, "mobile": True},
        "pages": [{"id": f"page_{uuid.uuid4().hex[:8]}", "name": "Home", "path": "/", "rootId": root}],
        "nodes": {
            root: {
                "id": root,
                "type": "container",
                "props": {"direction": "column", "gap": 16, "align": "center"},
                "style": {"paddingY": 96, "paddingX": 24},
                "children": [title, intro],
            },
            title: {
                "id": title,
                "type": "heading",
                "props": {"text": business_name, "level": 1},
                "style": {"fontSize": 48, "fontWeight": 800, "textAlign": "center"},
                "children": [],
            },
            intro: {
                "id": intro,
                "type": "text",
                "props": {"text": TAGLINES.get(industry, f"Welcome to {business_name}.")},
                "style": {"fontSize": 18, "color": "#6b7280", "textAlign": "center"},
                "children": [],
            },
        },
    }


def check_design(design: dict[str, Any]) -> None:
    """Rejects designs that are too large or not shaped like a Studio document."""
    size = len(json.dumps(design, separators=(",", ":")).encode())
    if size > get_settings().max_design_bytes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "This design is too large")

    pages, nodes = design.get("pages"), design.get("nodes")
    if design.get("version") != 1 or not isinstance(pages, list) or not pages or not isinstance(nodes, dict):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "This is not a KIKI Studio design")
    for page in pages:
        if not isinstance(page, dict) or page.get("rootId") not in nodes:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A page points to a block that does not exist")
