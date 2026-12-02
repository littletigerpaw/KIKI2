"""Customer accounts at a store. The store is the address the customer is on (`host`),
and the account exists only at that store."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CustomerEmail
from app.db import get_session
from app.hosts import business_for_host
from app.models import Customer
from app.schemas import CustomerOut, CustomerSignup

router = APIRouter(prefix="/shop", tags=["customers"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The store's address the customer is on")]


@router.post("/account", status_code=status.HTTP_201_CREATED, response_model=CustomerOut)
def create_account(data: CustomerSignup, email: CustomerEmail, session: SessionDep, host: HostQuery) -> Customer:
    """Creates the signed-in customer's account at this store."""
    business, _ = business_for_host(session, host)
    customer = Customer(business_id=business.id, email=email, display_name=data.display_name.strip())
    session.add(customer)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have an account at this store. Please sign in.") from None
    session.refresh(customer)
    return customer


@router.get("/account", response_model=CustomerOut)
def get_account(email: CustomerEmail, session: SessionDep, host: HostQuery) -> Customer:
    """The signed-in customer's account at this store (404 if they haven't created one here)."""
    business, _ = business_for_host(session, host)
    customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email))
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There's no account for this email at this store yet")
    return customer
