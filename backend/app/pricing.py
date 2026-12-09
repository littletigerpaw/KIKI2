"""Prices, sales and discount codes: the one place that decides what something costs.

The store pages, the cart and checkout all use this, so a shopper always pays exactly
what they were shown. Everything is in whole cents.
"""

import uuid
from collections import defaultdict
from collections.abc import Iterable
from datetime import UTC, datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app import tax
from fastapi import HTTPException, status

from app.models import Business, Product, ProductVariant, Sale
from app.schemas import CartLine, OptionIn, PublicProduct, PublicVariant, Quote, QuoteLine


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


def variants_by_product(session: Session, product_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, list[ProductVariant]]:
    found: dict[uuid.UUID, list[ProductVariant]] = defaultdict(list)
    ids = list(product_ids)
    if ids:
        for v in session.scalars(
            select(ProductVariant).where(ProductVariant.product_id.in_(ids)).order_by(ProductVariant.position)
        ):
            found[v.product_id].append(v)
    return found


def _in_stock(stock: int | None) -> bool:
    return stock is None or stock > 0


def public_product(product: Product, variants: list[ProductVariant], sales: list[Sale]) -> PublicProduct:
    sale = best_sale(product, sales)

    def priced(cents: int) -> tuple[int, int | None]:
        return cents, (percent_off(cents, sale.percent_off) if sale else None)

    public_variants = [
        PublicVariant(
            id=v.id,
            values=v.values,
            price_cents=(p := priced(v.price_cents if v.price_cents is not None else product.price_cents))[0],
            sale_price_cents=p[1],
            in_stock=_in_stock(v.stock),
        )
        for v in variants
    ]
    if public_variants:
        cheapest = min(public_variants, key=lambda v: v.price_cents)
        price, sale_price = cheapest.price_cents, cheapest.sale_price_cents
        varies = len({v.price_cents for v in public_variants}) > 1
        in_stock = any(v.in_stock for v in public_variants)
    else:
        price, sale_price = priced(product.price_cents)
        varies, in_stock = False, _in_stock(product.stock)

    return PublicProduct(
        id=product.id,
        name=product.name,
        description=product.description,
        images=product.images,
        image_url=product.images[0] if product.images else None,
        category=product.category,
        price_cents=price,
        sale_price_cents=sale_price,
        sale_name=sale.name if sale else None,
        price_varies=varies,
        in_stock=in_stock,
        options=[OptionIn.model_validate(o) for o in product.options],
        variants=public_variants,
    )


def quote(session: Session, business_id: uuid.UUID, items: list[CartLine], code: str | None, channel: str = "online") -> Quote:
    """Prices a cart: automatic sales per item, then the discount code on the items it covers.
    `channel`: "online" (the website) or "in_store" (the Register): items not sold there are refused."""
    sales = running_sales(session, business_id)
    wanted: dict[tuple[uuid.UUID, uuid.UUID | None], int] = {}
    for item in items:  # the same product (and variant) twice becomes one line
        key = (item.product_id, item.variant_id)
        wanted[key] = wanted.get(key, 0) + item.quantity

    product_ids = {pid for pid, _ in wanted}
    products = {
        p.id: p
        for p in session.scalars(
            select(Product).where(
                Product.business_id == business_id, Product.id.in_(product_ids), Product.status == "active"
            )
        )
    }
    variants = {v.id: v for vs in variants_by_product(session, products).values() for v in vs}

    lines: list[QuoteLine] = []
    problems: list[str] = []
    for (product_id, variant_id), quantity in wanted.items():
        product = products.get(product_id)
        if product is None or not (product.sell_online if channel == "online" else product.sell_in_store):
            problems.append("An item in your cart is no longer available" if channel == "online" else "That item isn't sold in store")
            continue
        variant = variants.get(variant_id) if variant_id else None
        if product.options and (variant is None or variant.product_id != product.id):
            problems.append(f"Please choose options for {product.name} again")
            continue
        if not product.options and variant_id is not None:
            problems.append(f"Please add {product.name} to your cart again")
            continue

        label = variant.label if variant else None
        full_name = f"{product.name} ({label})" if label else product.name
        stock = variant.stock if variant else product.stock
        if stock is not None and stock < quantity:
            problems.append(f"{full_name} is sold out" if stock == 0 else f"Only {stock} {full_name} left")
            continue

        base = variant.price_cents if variant and variant.price_cents is not None else product.price_cents
        sale = best_sale(product, sales)
        unit = percent_off(base, sale.percent_off) if sale else base
        lines.append(
            QuoteLine(
                product_id=product.id,
                variant_id=variant.id if variant else None,
                variant_label=label,
                name=product.name,
                image_url=product.images[0] if product.images else None,
                original_price_cents=base,
                unit_price_cents=unit,
                quantity=quantity,
                line_total_cents=unit * quantity,
            )
        )

    subtotal = sum(line.line_total_cents for line in lines)
    discount, applied, code_error = 0, None, None
    off: dict[int, int] = {}  # discount on each line (by position)
    if code and code.strip():
        entered = code.strip().upper()
        coded = next((s for s in sales if s.code == entered and "products" in (s.applies_to or ["products"])), None)
        if coded is None:
            code_error = "This code isn't valid"
        else:
            covered = [line for line in lines if _applies(coded, line.product_id)]
            if not covered:
                code_error = "This code doesn't apply to the items in your cart"
            else:
                for n, line in enumerate(lines):
                    if line in covered:
                        off[n] = line.line_total_cents - percent_off(line.line_total_cents, coded.percent_off)
                discount = sum(off.values())
                applied = entered

    business = session.get(Business, business_id)
    taxable = sum(line.line_total_cents - off.get(n, 0) for n, line in enumerate(lines) if products[line.product_id].taxable)
    tax_cents = tax.of(taxable, tax.rate(business, "products"))

    return Quote(
        lines=lines,
        subtotal_cents=subtotal,
        discount_cents=discount,
        discount_code=applied,
        code_error=code_error,
        tax_cents=tax_cents,
        tax_label=business.tax_label if business else "Sales tax",
        total_cents=subtotal - discount + tax_cents,
        problems=problems,
    )


# ---------- Discount codes beyond the shop (bookings, tickets, rentals) ----------

CODE_KINDS = ("products", "bookings", "tickets", "rentals")
KIND_NAMES = {"products": "products", "bookings": "bookings", "tickets": "tickets", "rentals": "rentals"}


def find_code(session: Session, business_id: uuid.UUID, code: str | None, kind: str) -> Sale | None:
    """The running discount code for this kind of purchase. None when no code was entered;
    a clear error when it isn't valid or doesn't work here."""
    if not code or not code.strip():
        return None
    entered = code.strip().upper()
    sale = next((s for s in running_sales(session, business_id) if s.code == entered), None)
    if sale is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "This discount code isn't valid")
    if kind not in (sale.applies_to or ["products"]):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"This code doesn't work on {KIND_NAMES.get(kind, kind)}")
    return sale


def code_off(cents: int, sale: Sale | None) -> int:
    """How much the code takes off this amount."""
    return cents - percent_off(cents, sale.percent_off) if sale else 0
