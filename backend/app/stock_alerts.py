"""Back-in-stock alerts: shoppers leave their email on a sold-out product (or size/color); when it's
available again they're emailed once. Checked right after the team edits a product, and on the
regular job (which also catches stock coming back from refunds)."""

from collections import defaultdict
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails
from app.models import Business, Product, ProductVariant, StockAlert


def available(product: Product, variant: ProductVariant | None) -> bool:
    if product.status != "active" or not product.sell_online:
        return False
    holder = variant if variant is not None else product
    return holder.stock is None or holder.stock > 0


def sweep(session: Session, business: Business) -> int:
    """Emails everyone whose item is back. Returns how many were emailed."""
    waiting = list(session.scalars(select(StockAlert).where(StockAlert.business_id == business.id, StockAlert.notified_at.is_(None)).limit(500)))
    if not waiting:
        return 0
    products = {p.id: p for p in session.scalars(select(Product).where(Product.id.in_({a.product_id for a in waiting})))}
    variant_ids = {a.variant_id for a in waiting if a.variant_id}
    variants = {v.id: v for v in session.scalars(select(ProductVariant).where(ProductVariant.id.in_(variant_ids)))} if variant_ids else {}
    url = emails.store_url(session, business)
    mails = []
    now = datetime.now(UTC)
    by_item: dict[tuple, list[StockAlert]] = defaultdict(list)
    for a in waiting:
        by_item[(a.product_id, a.variant_id)].append(a)
    for (pid, vid), alerts in by_item.items():
        product, variant = products.get(pid), variants.get(vid) if vid else None
        if product is None or (vid and variant is None) or not available(product, variant):
            continue
        name = product.name + (f" ({' / '.join(variant.values)})" if variant is not None else "")
        link = f"{url}/products/{product.id}" + (f"?variant={variant.id}" if variant is not None else "")
        for a in alerts:
            a.notified_at = now
            mails.append(emails.back_in_stock(business.name, a.email, name, product.images[0] if product.images else None, link))
    session.commit()
    for m in mails:
        emails.deliver(m)
    return len(mails)
