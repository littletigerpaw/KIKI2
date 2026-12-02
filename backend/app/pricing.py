"""Prices, sales and discount codes: the one place that decides what something costs.

The store pages, the cart and checkout all use this, so a shopper always pays exactly
what they were shown. Everything is in whole cents.
"""

import uuid
from collections.abc import Iterable
from datetime import UTC, datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Product, Sale
from app.schemas import CartLine, PublicProduct, Quote, QuoteLine


def percent_off(cents: int, percent: int) -> int:
    """The price after `percent`% off, rounded to the nearest cent."""
    return (cents * (100 - percent) + 50) // 100


def _applies(sale: Sale, product_id: uuid.UUID) -> bool:
    return sale.product_ids is None or product_id in sale.product_ids


def running_sales(session: Session, business_id: uuid.UUID, now: datetime | None = None) -> list[Sale]:
    """Sales that are switched on and inside their dates right now."""
    now = now or datetime.now(UTC)
    return list(
        session.scalars(
            select(Sale).where(
                Sale.business_id == business_id,
                Sale.active,
                or_(Sale.starts_at.is_(None), Sale.starts_at <= now),
                or_(Sale.ends_at.is_(None), Sale.ends_at > now),
            )
        )
    )


def best_sale(product: Product, sales: Iterable[Sale]) -> Sale | None:
    """The biggest automatic sale (no code) on this product."""
    matching = [s for s in sales if s.code is None and _applies(s, product.id)]
    return max(matching, key=lambda s: s.percent_off, default=None)


def public_product(product: Product, sales: list[Sale]) -> PublicProduct:
    sale = best_sale(product, sales)
    return PublicProduct(
        id=product.id,
        name=product.name,
        description=product.description,
        image_url=product.image_url,
        category=product.category,
        price_cents=product.price_cents,
        sale_price_cents=percent_off(product.price_cents, sale.percent_off) if sale else None,
        sale_name=sale.name if sale else None,
        in_stock=product.stock is None or product.stock > 0,
    )


def quote(session: Session, business_id: uuid.UUID, items: list[CartLine], code: str | None) -> Quote:
    """Prices a cart: automatic sales per item, then the discount code on the items it covers."""
    sales = running_sales(session, business_id)
    wanted: dict[uuid.UUID, int] = {}
    for item in items:  # the same product twice becomes one line
        wanted[item.product_id] = wanted.get(item.product_id, 0) + item.quantity

    products = {
        p.id: p
        for p in session.scalars(
            select(Product).where(Product.business_id == business_id, Product.id.in_(wanted), Product.status == "active")
        )
    }
    lines: list[QuoteLine] = []
    problems: list[str] = []
    for product_id, quantity in wanted.items():
        product = products.get(product_id)
        if product is None:
            problems.append("An item in your cart is no longer available")
            continue
        if product.stock is not None and product.stock < quantity:
            problems.append(
                f"{product.name} is sold out" if product.stock == 0 else f"Only {product.stock} {product.name} left"
            )
            continue
        sale = best_sale(product, sales)
        unit = percent_off(product.price_cents, sale.percent_off) if sale else product.price_cents
        lines.append(
            QuoteLine(
                product_id=product.id,
                name=product.name,
                image_url=product.image_url,
                original_price_cents=product.price_cents,
                unit_price_cents=unit,
                quantity=quantity,
                line_total_cents=unit * quantity,
            )
        )

    subtotal = sum(line.line_total_cents for line in lines)
    discount, applied, code_error = 0, None, None
    if code and code.strip():
        entered = code.strip().upper()
        coded = next((s for s in sales if s.code == entered), None)
        if coded is None:
            code_error = "This code isn't valid"
        else:
            covered = [line for line in lines if _applies(coded, line.product_id)]
            if not covered:
                code_error = "This code doesn't apply to the items in your cart"
            else:
                discount = sum(line.line_total_cents - percent_off(line.line_total_cents, coded.percent_off) for line in covered)
                applied = entered

    return Quote(
        lines=lines,
        subtotal_cents=subtotal,
        discount_cents=discount,
        discount_code=applied,
        code_error=code_error,
        total_cents=subtotal - discount,
        problems=problems,
    )
