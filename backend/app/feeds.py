"""Product catalog feeds for ad and shopping platforms.

One feed in the Google/Meta product-data format, as RSS-XML and as CSV. Meta (Facebook and
Instagram Shops), Google Merchant Center, TikTok and Pinterest all read it. Each size/color
combination is its own item, grouped by `item_group_id`. Platforms need a photo for every
item, so products without one are left out (the Marketing tab says how many).
"""

import csv
import io
from dataclasses import dataclass
from xml.sax.saxutils import escape

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Business, Product
from app.pricing import public_product, running_sales, variants_by_product

# Option names the platforms understand as their own fields.
KNOWN_OPTIONS = {"size": "size", "color": "color", "colour": "color", "material": "material", "pattern": "pattern"}
FIELDS = [
    "id", "item_group_id", "title", "description", "availability", "condition", "price", "sale_price",
    "link", "image_link", "additional_image_link", "brand", "product_type", "size", "color", "material", "pattern",
]


@dataclass
class Feed:
    items: list[dict[str, str]]
    left_out: int  # products without a photo


def _price(cents: int) -> str:
    return f"{cents / 100:.2f} USD"


def build(session: Session, business: Business, store_url: str) -> Feed:
    products = list(
        session.scalars(
            select(Product).where(Product.business_id == business.id, Product.status == "active").order_by(Product.created_at)
        )
    )
    sales = running_sales(session, business.id)
    variants = variants_by_product(session, [p.id for p in products])
    items: list[dict[str, str]] = []
    left_out = 0
    for product in products:
        if not product.images:
            left_out += 1
            continue
        shown = public_product(product, variants[product.id], sales)
        base = {
            "title": product.name,
            "description": (product.description or product.name)[:5000],
            "condition": "new",
            "link": f"{store_url}/products/{product.id}",
            "image_link": product.images[0],
            "additional_image_link": ",".join(product.images[1:10]),
            "brand": business.name,
            "product_type": product.category or "",
        }
        if not shown.variants:
            items.append(
                {
                    **base,
                    "id": str(product.id),
                    "item_group_id": "",
                    "availability": "in stock" if shown.in_stock else "out of stock",
                    "price": _price(shown.price_cents),
                    "sale_price": _price(shown.sale_price_cents) if shown.sale_price_cents is not None else "",
                }
            )
            continue
        names = [o.name for o in shown.options]
        for variant in shown.variants:
            extra, other = {}, []
            for name, value in zip(names, variant.values, strict=True):
                if (field := KNOWN_OPTIONS.get(name.strip().lower())) and field not in extra:
                    extra[field] = value
                else:
                    other.append(value)
            items.append(
                {
                    **base,
                    **extra,
                    "id": str(variant.id),
                    "item_group_id": str(product.id),
                    "title": f"{product.name} - {' / '.join(variant.values)}",
                    "availability": "in stock" if variant.in_stock else "out of stock",
                    "price": _price(variant.price_cents),
                    "sale_price": _price(variant.sale_price_cents) if variant.sale_price_cents is not None else "",
                    "link": f"{base['link']}?variant={variant.id}",
                }
            )
    return Feed(items=items, left_out=left_out)


def as_xml(feed: Feed, business: Business, store_url: str) -> str:
    entries = []
    for item in feed.items:
        fields = "".join(f"<g:{k}>{escape(v)}</g:{k}>" for k in FIELDS if (v := item.get(k)))
        entries.append(f"<item>{fields}</item>")
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>'
        f"<title>{escape(business.name)}</title><link>{escape(store_url)}</link>"
        f"<description>{escape(business.name)} products</description>{''.join(entries)}</channel></rss>"
    )


def as_csv(feed: Feed) -> str:
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=FIELDS, extrasaction="ignore")
    writer.writeheader()
    for item in feed.items:
        # Text starting with = + - @ could run as a formula if someone opens the file in a spreadsheet.
        writer.writerow({k: ("'" + v if v[:1] in "=+-@" else v) for k, v in item.items()})
    return out.getvalue()


def feed_urls(api_url: str, host: str) -> dict[str, str]:
    return {
        "xml": f"{api_url}/public/feeds/products.xml?host={host}",
        "csv": f"{api_url}/public/feeds/products.csv?host={host}",
    }

