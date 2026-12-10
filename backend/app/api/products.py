"""A store's products, managed from the dashboard. Everyone on the team can see them;
owners and admins add, edit and remove them."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app import stock_alerts
from app.models import Business, Product, ProductVariant, StockAlert
from app.pricing import variants_by_product
from app.schemas import ProductIn, ProductOut, VariantOut

router = APIRouter(prefix="/businesses/{business_id}/products", tags=["products"])
SessionDep = Annotated[Session, Depends(get_session)]
PRODUCT_FIELDS = ("name", "description", "price_cents", "images", "category", "stock", "status", "sku", "barcode", "sell_online", "sell_in_store", "taxable")


def _get(session: Session, business_id: uuid.UUID, product_id: uuid.UUID) -> Product:
    product = session.scalar(select(Product).where(Product.id == product_id, Product.business_id == business_id))
    if product is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    return product


def _out(product: Product, variants: list[ProductVariant]) -> ProductOut:
    return ProductOut.model_validate(
        {
            **{f: getattr(product, f) for f in (*PRODUCT_FIELDS, "options", "id", "created_at", "updated_at")},
            "variants": [VariantOut.model_validate(v) for v in variants],
        }
    )


def _save(session: Session, business_id: uuid.UUID, product: Product, data: ProductIn) -> ProductOut:
    """Writes the product and its variants. A variant that keeps the same choices (e.g. M / Blue)
    keeps its id, so shoppers' carts and past orders still point at it."""
    try:
        return _write(session, business_id, product, data)
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That SKU or barcode is already used by another product") from None


def _write(session: Session, business_id: uuid.UUID, product: Product, data: ProductIn) -> ProductOut:
    for field in PRODUCT_FIELDS:
        setattr(product, field, getattr(data, field))
    product.sku, product.barcode = (data.sku or "").strip() or None, (data.barcode or "").strip() or None
    product.options = [o.model_dump() for o in data.options]
    session.flush()

    existing = {tuple(v.values): v for v in variants_by_product(session, [product.id])[product.id]}
    wanted = {tuple(v.values): v for v in data.variants}
    for values, variant in existing.items():
        if values not in wanted:
            session.delete(variant)
    for position, (values, incoming) in enumerate(wanted.items()):
        variant = existing.get(values) or ProductVariant(business_id=business_id, product_id=product.id, values=list(values))
        variant.price_cents, variant.stock, variant.position = incoming.price_cents, incoming.stock, position
        variant.sku, variant.barcode = (incoming.sku or "").strip() or None, (incoming.barcode or "").strip() or None
        session.add(variant)
    session.commit()
    session.refresh(product)
    return _out(product, variants_by_product(session, [product.id])[product.id])


@router.get("", response_model=list[ProductOut])
def list_products(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[ProductOut]:
    require_member(session, user, business_id)
    products = list(
        session.scalars(select(Product).where(Product.business_id == business_id).order_by(Product.created_at.desc()))
    )
    variants = variants_by_product(session, [p.id for p in products])
    waiting = dict(session.execute(select(StockAlert.product_id, func.count()).where(StockAlert.business_id == business_id, StockAlert.notified_at.is_(None))
                                   .group_by(StockAlert.product_id)).all())
    out = [_out(p, variants[p.id]) for p in products]
    for o in out:
        o.waiting = waiting.get(o.id, 0)
    return out


@router.get("/{product_id}", response_model=ProductOut)
def get_product(business_id: uuid.UUID, product_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> ProductOut:
    require_member(session, user, business_id)
    product = _get(session, business_id, product_id)
    return _out(product, variants_by_product(session, [product.id])[product.id])


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ProductOut)
def create_product(business_id: uuid.UUID, data: ProductIn, user: CurrentUser, session: SessionDep) -> ProductOut:
    require_member(session, user, business_id, minimum_role="admin")
    product = Product(business_id=business_id)
    session.add(product)
    return _save(session, business_id, product, data)


@router.put("/{product_id}", response_model=ProductOut)
def update_product(
    business_id: uuid.UUID, product_id: uuid.UUID, data: ProductIn, user: CurrentUser, session: SessionDep
) -> ProductOut:
    require_member(session, user, business_id, minimum_role="admin")
    out = _save(session, business_id, _get(session, business_id, product_id), data)
    business = session.get(Business, business_id)
    if business is not None:
        stock_alerts.sweep(session, business)  # restocked? tell whoever was waiting, right away
    return out


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(business_id: uuid.UUID, product_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Past orders keep the product's name and price."""
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_get(session, business_id, product_id))
    session.commit()
