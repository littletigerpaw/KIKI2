"""Team availability: each team member's own working hours (optional) and time off. Owners and
admins manage everyone's; staff manage their own."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import hours as module_hours
from app.api.bookings import BookingOut, HoursIn, booking_out
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Booking, Business, Membership, StaffHours, StaffTimeOff, User

router = APIRouter(prefix="/businesses/{business_id}/availability", tags=["team availability"])
SessionDep = Annotated[Session, Depends(get_session)]


class TimeOffOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    starts_at: datetime
    ends_at: datetime
    reason: str | None


class MemberAvailability(BaseModel):
    user_id: uuid.UUID
    name: str
    role: str
    hours: list[HoursIn] | None  # None = works the business's hours
    time_off: list[TimeOffOut]  # coming up


def _check(session: Session, user, business_id: uuid.UUID, member_id: uuid.UUID) -> None:  # noqa: ANN001
    me = require_member(session, user, business_id)
    if me.role == "staff" and user.id != member_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only change your own availability")
    if session.scalar(select(Membership.user_id).where(Membership.business_id == business_id, Membership.user_id == member_id)) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not on this team")


def _member(session: Session, business_id: uuid.UUID, m: Membership, u: User) -> MemberAvailability:
    rows = list(session.scalars(select(StaffHours).where(StaffHours.business_id == business_id, StaffHours.user_id == m.user_id)
                                .order_by(StaffHours.weekday, StaffHours.opens)))
    away = session.scalars(select(StaffTimeOff).where(StaffTimeOff.business_id == business_id, StaffTimeOff.user_id == m.user_id,
                                                      StaffTimeOff.ends_at > datetime.now(UTC)).order_by(StaffTimeOff.starts_at))
    return MemberAvailability(user_id=m.user_id, name=u.display_name or u.email.split("@")[0], role=m.role,
                              hours=[HoursIn(weekday=h.weekday, opens=h.opens, closes=h.closes) for h in rows] or None,
                              time_off=[TimeOffOut.model_validate(t) for t in away])


@router.get("", response_model=list[MemberAvailability])
def team_availability(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[MemberAvailability]:
    require_member(session, user, business_id)
    rows = session.execute(select(Membership, User).join(User, User.id == Membership.user_id).where(Membership.business_id == business_id)
                           .order_by(User.email))
    return [_member(session, business_id, m, u) for m, u in rows]


class HoursUpdate(BaseModel):
    hours: list[HoursIn] | None = Field(default=None, max_length=50)  # None or [] = the business's hours

    @field_validator("hours")
    @classmethod
    def _week(cls, v: list[HoursIn] | None) -> list[HoursIn] | None:
        if v:
            module_hours.check_week([(h.weekday, h.opens, h.closes) for h in v])
        return v or None


@router.put("/{member_id}/hours", response_model=MemberAvailability)
def save_hours(business_id: uuid.UUID, member_id: uuid.UUID, data: HoursUpdate, user: CurrentUser, session: SessionDep) -> MemberAvailability:
    """Someone's own weekly working hours (customers only book them then), or back to the business's hours."""
    _check(session, user, business_id, member_id)
    session.execute(delete(StaffHours).where(StaffHours.business_id == business_id, StaffHours.user_id == member_id))
    session.add_all(StaffHours(business_id=business_id, user_id=member_id, **h.model_dump()) for h in data.hours or [])
    session.commit()
    m = session.scalar(select(Membership).where(Membership.business_id == business_id, Membership.user_id == member_id))
    return _member(session, business_id, m, session.get(User, member_id))


class TimeOffIn(BaseModel):
    starts_at: datetime
    ends_at: datetime
    reason: str | None = Field(default=None, max_length=120)

    @model_validator(mode="after")
    def _order(self) -> "TimeOffIn":
        if self.starts_at.tzinfo is None or self.ends_at.tzinfo is None:
            raise ValueError("Times need a time zone")
        if self.ends_at <= self.starts_at:
            raise ValueError("Time off must end after it starts")
        return self


class TimeOffAdded(BaseModel):
    time_off: TimeOffOut
    conflicts: list[BookingOut]  # their bookings during it: move or cancel these


@router.post("/{member_id}/time-off", response_model=TimeOffAdded, status_code=status.HTTP_201_CREATED)
def add_time_off(business_id: uuid.UUID, member_id: uuid.UUID, data: TimeOffIn, user: CurrentUser, session: SessionDep) -> TimeOffAdded:
    """Blocks bookings with this person. Bookings they already have then are listed, to move or cancel."""
    _check(session, user, business_id, member_id)
    t = StaffTimeOff(business_id=business_id, user_id=member_id, starts_at=data.starts_at, ends_at=data.ends_at,
                     reason=(data.reason or "").strip() or None, created_by=user.email)
    session.add(t)
    session.commit()
    business = session.get(Business, business_id)
    assert business is not None
    clashes = list(session.scalars(select(Booking).where(Booking.business_id == business_id, Booking.staff_user_id == member_id,
                                                         Booking.status == "confirmed", Booking.starts_at < data.ends_at,
                                                         Booking.ends_at > data.starts_at).order_by(Booking.starts_at)))
    return TimeOffAdded(time_off=TimeOffOut.model_validate(t), conflicts=booking_out(session, clashes, business.timezone))


@router.delete("/{member_id}/time-off/{time_off_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_time_off(business_id: uuid.UUID, member_id: uuid.UUID, time_off_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    _check(session, user, business_id, member_id)
    t = session.scalar(select(StaffTimeOff).where(StaffTimeOff.id == time_off_id, StaffTimeOff.business_id == business_id,
                                                  StaffTimeOff.user_id == member_id))
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    session.delete(t)
    session.commit()
