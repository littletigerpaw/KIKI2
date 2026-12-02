"""A business's customers, as seen from its dashboard."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Customer
from app.schemas import CustomerOut

router = APIRouter(prefix="/businesses/{business_id}/customers", tags=["customers"])


@router.get("", response_model=list[CustomerOut])
def list_customers(
    business_id: uuid.UUID, user: CurrentUser, session: Annotated[Session, Depends(get_session)]
) -> list[Customer]:
    """Everyone who has created an account at this store, newest first."""
    require_member(session, user, business_id)
    return list(
        session.scalars(
            select(Customer).where(Customer.business_id == business_id).order_by(Customer.created_at.desc())
        )
    )
