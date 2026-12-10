"""Design packages: the owner's side (brief, messages, approve or ask for changes) and KIKI's side
(KIKI admin -> Designs: assign, set status, share a preview, message the owner)."""

import uuid
from datetime import UTC, date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, HttpUrl
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import design_orders as orders
from app import emails
from app.api.admin import AdminUser, PersonAdmin, _business, log
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, DesignMessage, DesignOrder

router = APIRouter(tags=["designs"])
admin_router = APIRouter(prefix="/admin/designs", tags=["platform admin"])
SessionDep = Annotated[Session, Depends(get_session)]


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    side: str  # owner | kiki
    author: str
    body: str
    created_at: datetime


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    business_id: uuid.UUID
    business_name: str
    kind: str
    name: str = ""
    status: str
    paid_cents: int
    brief: dict[str, str]
    brief_at: datetime | None
    due_on: date | None
    preview_url: str | None
    revisions: int
    created_at: datetime
    updated_at: datetime
    delivered_at: datetime | None
    messages: list[MessageOut] = []


class AdminOrderOut(OrderOut):
    assigned_to: str | None
    internal_notes: str | None
    late: bool = False


def _messages(session: Session, order_id: uuid.UUID) -> list[MessageOut]:
    rows = session.scalars(select(DesignMessage).where(DesignMessage.order_id == order_id).order_by(DesignMessage.created_at))
    return [MessageOut.model_validate(m) for m in rows]


def _out(session: Session, order: DesignOrder, model: type[OrderOut] = OrderOut) -> OrderOut:
    out = model.model_validate(order)
    out.name = orders.NAMES[order.kind]
    out.messages = _messages(session, order.id)
    if isinstance(out, AdminOrderOut):
        out.late = bool(order.due_on and order.due_on < date.today() and order.status in ("paid", "in_progress"))
    return out


def _owners(session: Session, business_id: uuid.UUID) -> list[str]:
    return emails.team_emails(session, business_id)


# ---------- The owner's side ----------

def _mine(session: Session, user, business_id: uuid.UUID, role: str = "admin") -> DesignOrder:  # noqa: ANN001
    require_member(session, user, business_id, role)
    order = session.scalar(select(DesignOrder).where(DesignOrder.business_id == business_id, DesignOrder.status != "cancelled")
                           .order_by(DesignOrder.created_at.desc()).limit(1))
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No design package yet")
    return order


@router.get("/businesses/{business_id}/design-order", response_model=OrderOut | None)
def my_order(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> OrderOut | None:
    """The business's design package, if it bought one (with the brief fields to fill in)."""
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    if business is not None and orders.ensure_order(session, business) is not None:
        session.commit()
    try:
        return _out(session, _mine(session, user, business_id))
    except HTTPException:
        return None


@router.get("/design-brief-fields")
def brief_fields() -> dict[str, str]:
    return orders.BRIEF_FIELDS


class BriefIn(BaseModel):
    about: str = Field(min_length=10, max_length=3000)
    customers: str = Field(default="", max_length=2000)
    style: str = Field(default="", max_length=2000)
    colors: str = Field(default="", max_length=1000)
    likes: str = Field(default="", max_length=3000)
    pages: str = Field(default="", max_length=2000)
    notes: str = Field(default="", max_length=3000)


@router.put("/businesses/{business_id}/design-order/brief", response_model=OrderOut)
def send_brief(business_id: uuid.UUID, data: BriefIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> OrderOut:
    """Tells the designers about the business (can be updated until the design is delivered)."""
    order = _mine(session, user, business_id)
    if order.status in ("delivered", "cancelled"):
        raise HTTPException(status.HTTP_409_CONFLICT, "This design is finished")
    first = order.brief_at is None
    order.brief = {k: v.strip() for k, v in data.model_dump().items()}
    order.brief_at, order.updated_at = datetime.now(UTC), datetime.now(UTC)
    session.commit()
    background.add_task(emails.deliver, orders.team_alert(session, order, "Brief received" if first else "Brief updated",
                                                          f"{order.business_name} {'sent' if first else 'updated'} their design brief."))
    return _out(session, order)


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


@router.post("/businesses/{business_id}/design-order/messages", response_model=OrderOut)
def owner_message(business_id: uuid.UUID, data: MessageIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> OrderOut:
    order = _mine(session, user, business_id)
    session.add(DesignMessage(order_id=order.id, side="owner", author=user.email, body=data.body.strip()))
    order.updated_at = datetime.now(UTC)
    session.commit()
    background.add_task(emails.deliver, orders.team_alert(session, order, "New message", f"{user.email}: {data.body.strip()[:500]}"))
    return _out(session, order)


@router.post("/businesses/{business_id}/design-order/approve", response_model=OrderOut)
def approve(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> OrderOut:
    """The owner is happy with the preview: KIKI puts it live and the order is delivered."""
    order = _mine(session, user, business_id, "owner")
    if order.status != "review":
        raise HTTPException(status.HTTP_409_CONFLICT, "There's no preview to approve yet")
    business = session.get(Business, business_id)
    orders.set_status(session, order, business, "delivered")  # type: ignore[arg-type]
    session.add(DesignMessage(order_id=order.id, side="owner", author=user.email, body="Approved the design ✓"))
    session.commit()
    background.add_task(emails.deliver, orders.team_alert(session, order, "Design approved", f"{order.business_name} approved their design. Put it live."))
    return _out(session, order)


@router.post("/businesses/{business_id}/design-order/changes", response_model=OrderOut)
def ask_changes(business_id: uuid.UUID, data: MessageIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> OrderOut:
    """The owner wants changes to the preview."""
    order = _mine(session, user, business_id, "owner")
    if order.status != "review":
        raise HTTPException(status.HTTP_409_CONFLICT, "There's no preview to change yet")
    business = session.get(Business, business_id)
    orders.set_status(session, order, business, "in_progress")  # type: ignore[arg-type]
    order.revisions += 1
    session.add(DesignMessage(order_id=order.id, side="owner", author=user.email, body=f"Changes requested: {data.body.strip()}"))
    session.commit()
    background.add_task(emails.deliver, orders.team_alert(session, order, "Changes requested", f"{user.email}: {data.body.strip()[:500]}"))
    return _out(session, order)


# ---------- KIKI's side ----------

@admin_router.get("", response_model=list[AdminOrderOut])
def all_orders(_: AdminUser, session: SessionDep, state: Literal["open", "delivered", "all"] = "open") -> list[OrderOut]:
    """Open orders oldest first (waiting longest at the top); delivered ones newest first."""
    query = select(DesignOrder)
    if state == "open":
        query = query.where(DesignOrder.status.in_(("paid", "in_progress", "review"))).order_by(DesignOrder.created_at)
    elif state == "delivered":
        query = query.where(DesignOrder.status == "delivered").order_by(DesignOrder.delivered_at.desc())
    else:
        query = query.order_by(DesignOrder.created_at.desc())
    return [_out(session, o, AdminOrderOut) for o in session.scalars(query.limit(200))]


class Update(BaseModel):
    status: Literal["in_progress", "review", "delivered", "cancelled"] | None = None
    assigned_to: str | None = Field(default=None, max_length=320)
    due_on: date | None = None
    preview_url: HttpUrl | None = None
    internal_notes: str | None = Field(default=None, max_length=10000)
    message: str | None = Field(default=None, max_length=5000)  # sent to the owner with a status change


def _order(session: Session, order_id: uuid.UUID) -> DesignOrder:
    order = session.get(DesignOrder, order_id)
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Design order not found")
    return order


OWNER_NEWS = {
    "in_progress": ("Our designers have started", "Our designers have started on your site. We'll send you a preview to review before anything goes live."),
    "review": ("Your design is ready to review", "Your new design is ready for you to look at. Approve it, or tell us what to change."),
    "delivered": ("Your new design is live", "Your new design is live. You can keep adjusting it in KIKI Studio anytime."),
    "cancelled": ("Your design order was cancelled", "Your design order was cancelled. If this is unexpected, reply to this email."),
}


@admin_router.patch("/{order_id}", response_model=AdminOrderOut)
def update(order_id: uuid.UUID, data: Update, admin: AdminUser, session: SessionDep, background: BackgroundTasks) -> OrderOut:
    order = _order(session, order_id)
    business = _business(session, order.business_id)
    sent = data.model_fields_set
    if "assigned_to" in sent:
        order.assigned_to = (data.assigned_to or "").strip() or None
    if "due_on" in sent:
        order.due_on = data.due_on
    if "preview_url" in sent:
        order.preview_url = str(data.preview_url) if data.preview_url else None
    if "internal_notes" in sent:
        order.internal_notes = (data.internal_notes or "").strip() or None
    news = None
    if data.status and data.status != order.status:
        if data.status == "review" and not order.preview_url:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Add the preview link first, so the owner has something to look at")
        if data.status == "in_progress" and not order.brief_at:
            raise HTTPException(status.HTTP_409_CONFLICT, "They haven't sent their brief yet")
        orders.set_status(session, order, business, data.status)
        news = OWNER_NEWS[data.status]
        log(session, admin, f"design.{data.status}", order.business_name)
    if data.message and data.message.strip():
        session.add(DesignMessage(order_id=order.id, side="kiki", author="KIKI design team", body=data.message.strip()))
    order.updated_at = datetime.now(UTC)
    owners = _owners(session, order.business_id)
    session.commit()
    if news or (data.message and data.message.strip()):
        heading, text = news or ("A message from our designers", "")
        if data.message and data.message.strip():
            text = f"{text}\n\n{data.message.strip()}".strip()
        background.add_task(emails.deliver, orders.owner_update(order, owners, heading, text))
    return _out(session, order, AdminOrderOut)


class NewOrder(BaseModel):
    business_id: uuid.UUID
    kind: Literal["quick", "custom"]
    reason: str = Field(min_length=3, max_length=300)  # e.g. "Paid by invoice" or "Launch partner, free"
    paid_cents: int = Field(default=0, ge=0)


@admin_router.post("", response_model=AdminOrderOut, status_code=status.HTTP_201_CREATED)
def create(data: NewOrder, admin: PersonAdmin, session: SessionDep) -> OrderOut:
    """Adds a design order by hand (sold outside Stripe, or given free)."""
    business = _business(session, data.business_id)
    if session.scalar(select(DesignOrder.id).where(DesignOrder.business_id == business.id, DesignOrder.status.in_(("paid", "in_progress", "review")))):
        raise HTTPException(status.HTTP_409_CONFLICT, "They already have an open design order")
    order = DesignOrder(business_id=business.id, business_name=business.name, kind=data.kind, status="paid", paid_cents=data.paid_cents,
                        internal_notes=data.reason.strip())
    session.add(order)
    business.design_choice, business.design_status, business.studio_access = data.kind, "paid", True
    log(session, admin, "design.create", business.name, data.reason.strip())
    session.commit()
    return _out(session, order, AdminOrderOut)
