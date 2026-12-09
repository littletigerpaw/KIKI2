"""A business's public profile: logo, a line about it, contact details, address and social links.
Shown in the store's header and footer, link previews and search engines' structured data."""

import re

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas import URL_PATTERN, Address

# Where a bare handle ("@lunaboutique") points, per network.
SOCIAL_SITES = {
    "instagram": "https://instagram.com/",
    "facebook": "https://facebook.com/",
    "tiktok": "https://www.tiktok.com/@",
    "x": "https://x.com/",
    "youtube": "https://www.youtube.com/@",
}
SOCIAL_NAMES = {"instagram": "Instagram", "facebook": "Facebook", "tiktok": "TikTok", "x": "X", "youtube": "YouTube"}


def social_url(network: str, value: str) -> str:
    """A full link from what the owner typed: a link, a domain path or a handle."""
    v = value.strip()
    if re.match(r"^https?://", v, re.I):
        return v
    if "." in v.split("/")[0]:  # instagram.com/luna
        return f"https://{v}"
    return SOCIAL_SITES[network] + v.lstrip("@")


class Socials(BaseModel):
    instagram: str | None = Field(default=None, max_length=200)
    facebook: str | None = Field(default=None, max_length=200)
    tiktok: str | None = Field(default=None, max_length=200)
    x: str | None = Field(default=None, max_length=200)
    youtube: str | None = Field(default=None, max_length=200)

    @field_validator("*")
    @classmethod
    def _link(cls, v: str | None, info) -> str | None:  # noqa: ANN001
        if not v or not v.strip():
            return None
        url = social_url(info.field_name, v)
        if not re.match(URL_PATTERN, url) or " " in url:
            raise ValueError("Enter a link or a handle like @yourname")
        return url


class Profile(BaseModel):
    description: str = Field(default="", max_length=300, description="One or two sentences about the business")
    logo_url: str | None = Field(default=None, max_length=2000, pattern=r"^(https?://\S+|/\S+)$")
    phone: str | None = Field(default=None, max_length=40, pattern=r"^[0-9+()\-. ]{5,40}$")
    email: EmailStr | None = None
    address: Address | None = None
    show_address: bool = True  # e.g. a mobile groomer or home cleaner may hide theirs
    socials: Socials = Socials()

    @field_validator("description")
    @classmethod
    def _trim(cls, v: str) -> str:
        return v.strip()

    @field_validator("phone", "email", mode="before")
    @classmethod
    def _empty(cls, v: object) -> object:
        return None if isinstance(v, str) and not v.strip() else v


def of(business) -> Profile:  # noqa: ANN001
    return Profile.model_validate(business.profile or {})
