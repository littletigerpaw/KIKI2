"""A business's team: who can sign in to its dashboard, and with which role.

- Everyone on the team can see the team.
- Owners add admins or staff; admins add staff.
- Only owners change roles. Owners can remove admins and staff; admins can remove staff.
- The owner can't be changed or removed here.
- Only the owner sets hourly pay rates; owners and admins can see them (for payroll).
"""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import ROLE_RANK, CurrentUser, require_member
from app.db import get_session
from app.models import Membership, User
from app.schemas import MemberAdd, MemberOut, MemberRoleUpdate, PayRateUpdate

router = APIRouter(prefix="/businesses/{business_id}/members", tags=["team"])
SessionDep = Annotated[Session, Depends(get_session)]


def _out(membership: Membership, user: User, show_pay: bool = True) -> MemberOut:
    return MemberOut(
        user_id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=membership.role,
        workspace=membership.workspace,
        joined_at=membership.created_at,
        pay_rate_cents=membership.pay_rate_cents if show_pay else None,
        commission_percent=float(membership.commission_percent) if show_pay and membership.commission_percent is not None else None,
    )


def _target(session: Session, business_id: uuid.UUID, user_id: uuid.UUID) -> Membership:
    membership = session.scalar(
        select(Membership).where(Membership.business_id == business_id, Membership.user_id == user_id)
    )
    if membership is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That person isn't on this team")
    if membership.role == "owner":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "The owner can't be changed or removed")
    return membership


@router.get("", response_model=list[MemberOut])
def list_members(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[MemberOut]:
    me = require_member(session, user, business_id)
    show_pay = ROLE_RANK[me.role] >= ROLE_RANK["admin"]
    rows = session.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.business_id == business_id)
        .order_by(Membership.created_at)
    ).all()
    rows.sort(key=lambda r: -ROLE_RANK[r[0].role])
    return [_out(m, u, show_pay) for m, u in rows]


@router.post("", status_code=status.HTTP_201_CREATED, response_model=MemberOut)
def add_member(business_id: uuid.UUID, data: MemberAdd, user: CurrentUser, session: SessionDep) -> MemberOut:
    """Adds someone by email. They see the business the next time they sign in."""
    me = require_member(session, user, business_id, minimum_role="admin")
    if data.role == "admin" and me.role != "owner":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner can add admins")

    email = str(data.email).lower()
    person = session.scalar(select(User).where(User.email == email))
    if person is None:
        person = User(email=email)
        session.add(person)
        session.flush()
    elif session.scalar(
        select(Membership).where(Membership.business_id == business_id, Membership.user_id == person.id)
    ):
        raise HTTPException(status.HTTP_409_CONFLICT, "That person is already on this team")

    membership = Membership(business_id=business_id, user_id=person.id, role=data.role)
    session.add(membership)
    session.commit()
    session.refresh(membership)
    return _out(membership, person)


@router.patch("/{user_id}", response_model=MemberOut)
def change_role(
    business_id: uuid.UUID, user_id: uuid.UUID, data: MemberRoleUpdate, user: CurrentUser, session: SessionDep
) -> MemberOut:
    require_member(session, user, business_id, minimum_role="owner")
    membership = _target(session, business_id, user_id)
    membership.role = data.role
    session.commit()
    person = session.get(User, user_id)
    assert person is not None
    return _out(membership, person)


@router.put("/{user_id}/pay", response_model=MemberOut)
def set_pay_rate(
    business_id: uuid.UUID, user_id: uuid.UUID, data: PayRateUpdate, user: CurrentUser, session: SessionDep
) -> MemberOut:
    """Sets someone's hourly pay rate (owner only). Used to estimate pay on timesheets."""
    require_member(session, user, business_id, minimum_role="owner")
    membership = session.scalar(
        select(Membership).where(Membership.business_id == business_id, Membership.user_id == user_id)
    )
    if membership is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That person isn't on this team")
    membership.pay_rate_cents = data.pay_rate_cents
    if "commission_percent" in data.model_fields_set:
        membership.commission_percent = data.commission_percent
    session.commit()
    person = session.get(User, user_id)
    assert person is not None
    return _out(membership, person)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(business_id: uuid.UUID, user_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    me = require_member(session, user, business_id, minimum_role="admin")
    membership = _target(session, business_id, user_id)
    if membership.role == "admin" and me.role != "owner":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner can remove admins")
    session.delete(membership)
    session.commit()


class WorkspaceIn(BaseModel):
    workspace: Literal["both", "in_store", "online"]


@router.put("/{user_id}/workspace", response_model=MemberOut)
def set_workspace(business_id: uuid.UUID, user_id: uuid.UUID, data: WorkspaceIn, user: CurrentUser, session: SessionDep) -> MemberOut:
    """Where a staff member works: In store (the Register), Online, or both. Owners and admins
    always see both. Owners and admins can set this."""
    require_member(session, user, business_id, minimum_role="admin")
    membership = _target(session, business_id, user_id)
    membership.workspace = data.workspace
    session.commit()
    person = session.get(User, user_id)
    assert person is not None
    return _out(membership, person)
