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


def starter_design(business_name: str) -> dict[str, Any]:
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
                "props": {"text": "Welcome! Our new website is coming soon."},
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
