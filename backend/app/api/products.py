"""A store's products, managed from the dashboard. Everyone on the team can see them;
owners and admins add, edit and remove them."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Product
from app.schemas import ProductIn, ProductOut

router = APIRouter(prefix="/businesses/{business_id}/products", tags=["products"])
SessionDep = Annotated[Session, Depends(get_session)]


def _get(session: Session, business_id: uuid.UUID, product_id: uuid.UUID) -> Product:
    product = session.scalar(select(Product).where(Product.id == product_id, Product.business_id == business_id))
    if product is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    return product


@router.get("", response_model=list[ProductOut])
def list_products(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Product]:
    require_member(session, user, business_id)
    return list(session.scalars(select(Product).where(Product.business_id == business_id).order_by(Product.created_at.desc())))


@router.get("/{product_id}", response_model=ProductOut)
def get_product(business_id: uuid.UUID, product_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Product:
    require_member(session, user, business_id)
    return _get(session, business_id, product_id)


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ProductOut)
def create_product(business_id: uuid.UUID, data: ProductIn, user: CurrentUser, session: SessionDep) -> Product:
    require_member(session, user, business_id, minimum_role="admin")
    product = Product(business_id=business_id, **data.model_dump())
    session.add(product)
    session.commit()
    session.refresh(product)
    return product


@router.put("/{product_id}", response_model=ProductOut)
def update_product(
    business_id: uuid.UUID, product_id: uuid.UUID, data: ProductIn, user: CurrentUser, session: SessionDep
) -> Product:
    require_member(session, user, business_id, minimum_role="admin")
    product = _get(session, business_id, product_id)
    for key, value in data.model_dump().items():
        setattr(product, key, value)
    session.commit()
    session.refresh(product)
    return product


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(business_id: uuid.UUID, product_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Past orders keep the product's name and price."""
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_get(session, business_id, product_id))
    session.commit()
