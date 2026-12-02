"""A store's sales and discount codes. Everyone on the team can see them;
owners and admins create, change and remove them."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Sale
from app.schemas import SaleIn, SaleOut

router = APIRouter(prefix="/businesses/{business_id}/sales", tags=["sales"])
SessionDep = Annotated[Session, Depends(get_session)]
CODE_TAKEN = "You already have a discount code with that name"


def _get(session: Session, business_id: uuid.UUID, sale_id: uuid.UUID) -> Sale:
    sale = session.scalar(select(Sale).where(Sale.id == sale_id, Sale.business_id == business_id))
    if sale is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sale not found")
    return sale


def _save(session: Session, sale: Sale) -> Sale:
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, CODE_TAKEN) from None
    session.refresh(sale)
    return sale


@router.get("", response_model=list[SaleOut])
def list_sales(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Sale]:
    require_member(session, user, business_id)
    return list(session.scalars(select(Sale).where(Sale.business_id == business_id).order_by(Sale.created_at.desc())))


@router.post("", status_code=status.HTTP_201_CREATED, response_model=SaleOut)
def create_sale(business_id: uuid.UUID, data: SaleIn, user: CurrentUser, session: SessionDep) -> Sale:
    require_member(session, user, business_id, minimum_role="admin")
    sale = Sale(business_id=business_id, **data.model_dump())
    session.add(sale)
    return _save(session, sale)


@router.put("/{sale_id}", response_model=SaleOut)
def update_sale(business_id: uuid.UUID, sale_id: uuid.UUID, data: SaleIn, user: CurrentUser, session: SessionDep) -> Sale:
    require_member(session, user, business_id, minimum_role="admin")
    sale = _get(session, business_id, sale_id)
    for key, value in data.model_dump().items():
        setattr(sale, key, value)
    return _save(session, sale)


@router.delete("/{sale_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_sale(business_id: uuid.UUID, sale_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_get(session, business_id, sale_id))
    session.commit()
