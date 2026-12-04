"""Cleaning up uploaded photos before they're stored.

Every photo is opened and re-saved, which:
- removes hidden metadata, including the GPS location phones add (which could reveal where
  an owner lives or works) and anything else smuggled inside the file;
- turns it the right way up (phones often store photos sideways with a "rotate me" note);
- shrinks very large photos to at most 2000 pixels on the long side (plenty for any screen,
  and much less storage).

Animated GIFs are kept as they are (re-saving would lose the animation; GIFs carry no GPS).
"""

import io

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_SIDE = 2000
Image.MAX_IMAGE_PIXELS = 50_000_000  # refuse "decompression bombs" (tiny files that expand to huge images)

FORMATS = {"jpg": "JPEG", "png": "PNG", "webp": "WEBP", "gif": "GIF"}
CONTENT_TYPES = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}


class BadImage(Exception):
    pass


def clean(data: bytes, kind: str) -> bytes:
    """The photo, safe to publish. Raises BadImage if it can't be read as a real image."""
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning, ValueError):
        raise BadImage("We couldn't read that photo. Please try a different file.") from None
    if kind == "gif" and getattr(img, "is_animated", False):
        return data
    img = ImageOps.exif_transpose(img) or img
    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
    if kind == "jpg" and img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    out = io.BytesIO()
    options: dict = {"jpg": {"quality": 85, "optimize": True, "progressive": True}, "png": {"optimize": True},
                     "webp": {"quality": 85}, "gif": {}}[kind]
    img.save(out, FORMATS[kind], **options)  # a fresh file: no EXIF/GPS, no comments, no extra data
    return out.getvalue()
