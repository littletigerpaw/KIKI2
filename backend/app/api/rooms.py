"""Rooms (treatment rooms, studios, bays) that appointment services can need. See app/scheduling.py:
a time is free only when a team member and one of the service's rooms are both free."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import any_, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Room, Service

router = APIRouter(prefix="/businesses/{business_id}/rooms", tags=["bookings"])
SessionDep = Annotated[Session, Depends(get_session)]


class RoomIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    active: bool = True


class RoomOut(RoomIn):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    position: int
    services: int = 0  # how many services use it


def _out(session: Session, business_id: uuid.UUID, room: Room) -> RoomOut:
    out = RoomOut.model_validate(room)
    out.services = session.scalar(select(func.count()).select_from(Service).where(Service.business_id == business_id, room.id == any_(Service.room_ids))) or 0
    return out


@router.get("", response_model=list[RoomOut])
def rooms(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[RoomOut]:
    require_member(session, user, business_id)
    return [_out(session, business_id, r) for r in session.scalars(select(Room).where(Room.business_id == business_id).order_by(Room.position, Room.name))]


def _save(session: Session, room: Room) -> None:
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "There's already a room with that name") from None


@router.post("", response_model=RoomOut, status_code=status.HTTP_201_CREATED)
def add_room(business_id: uuid.UUID, data: RoomIn, user: CurrentUser, session: SessionDep) -> RoomOut:
    require_member(session, user, business_id, "admin")
    last = session.scalar(select(func.max(Room.position)).where(Room.business_id == business_id))
    room = Room(business_id=business_id, name=data.name.strip(), active=data.active, position=(last or 0) + 1)
    session.add(room)
    _save(session, room)
    return _out(session, business_id, room)


def _room(session: Session, business_id: uuid.UUID, room_id: uuid.UUID) -> Room:
    room = session.scalar(select(Room).where(Room.id == room_id, Room.business_id == business_id))
    if room is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Room not found")
    return room


@router.put("/{room_id}", response_model=RoomOut)
def update_room(business_id: uuid.UUID, room_id: uuid.UUID, data: RoomIn, user: CurrentUser, session: SessionDep) -> RoomOut:
    """Renaming, or closing a room (inactive: services that need it use their other rooms)."""
    require_member(session, user, business_id, "admin")
    room = _room(session, business_id, room_id)
    room.name, room.active = data.name.strip(), data.active
    _save(session, room)
    return _out(session, business_id, room)


@router.delete("/{room_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_room(business_id: uuid.UUID, room_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Removes the room from every service; past bookings keep their times (without a room)."""
    require_member(session, user, business_id, "admin")
    room = _room(session, business_id, room_id)
    for svc in session.scalars(select(Service).where(Service.business_id == business_id, room.id == any_(Service.room_ids))):
        svc.room_ids = [r for r in svc.room_ids if r != room.id] or None
    session.delete(room)
    session.commit()


def check_rooms(session: Session, business_id: uuid.UUID, room_ids: list[uuid.UUID] | None) -> None:
    if room_ids and session.scalar(select(func.count()).select_from(Room).where(Room.business_id == business_id, Room.id.in_(room_ids))) != len(set(room_ids)):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick rooms from your list")
