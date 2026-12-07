"""Class packs from the dashboard (the packs you sell, the packs customers hold, using credits at
the counter) and on the store (buy a pack, see yours, and which can pay for a booking).
Spending credits on a booking or tickets is in those checkouts."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import billing, emails, packs, payments, stripe_pay
from app.auth import CurrentUser, CustomerEmail, MaybeCustomerEmail, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Customer, Event, Pack, PackEntry, PackPlan, Service, Tour

router = APIRouter(tags=["class packs"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
KIND = "pack"


class Rule(BaseModel):
    kind: Literal["service", "event", "tour"]
    id: uuid.UUID | None = None  # None = all of that kind


class PlanIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)
    credits: int = Field(ge=1, le=500)
    price_cents: int = Field(ge=0, le=10_000_000)
    expires_days: int | None = Field(default=None, ge=1, le=3650, description="Empty = never expires")
    applies_to: list[Rule] = Field(min_length=1, max_length=100)
    active: bool = True
    position: int = 0


class PlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    description: str
    credits: int
    price_cents: int
    expires_days: int | None
    applies_to: list[Rule]
    active: bool
    position: int
    sold: int = 0


class PublicPlan(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    credits: int
    price_cents: int
    expires_days: int | None
    covers: list[str]  # e.g. ["All classes"], ["Vinyasa Flow", "Yin Yoga"]


class EntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    credits: int
    kind: str
    label: str | None
    credits_after: int
    by_email: str | None
    created_at: datetime


class PackOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    holder_name: str
    holder_email: str
    credits_total: int
    credits_left: int
    expires_at: datetime | None
    price_cents: int
    source: str
    status: str
    card_label: str | None
    created_at: datetime
    usable: bool = False
    covers: list[str] = []


class PackDetail(PackOut):
    history: list[EntryOut]


class PacksPage(BaseModel):
    packs: list[PackOut]
    credits_outstanding: int  # unused, unexpired credits: classes the business still owes
    sold_cents: int
    active: int


class Target(BaseModel):
    kind: str
    id: uuid.UUID
    name: str


class GiveIn(BaseModel):
    plan_id: uuid.UUID
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    paid_in_person: bool = Field(default=False, description="Sold at the counter (cash or another card machine)")


class ChangeIn(BaseModel):
    credits: int = Field(ge=-500, le=500)
    note: str | None = Field(default=None, max_length=200)


class StatusIn(BaseModel):
    status: Literal["active", "disabled"]


# ---------- Helpers ----------

def _names(session: Session, business_id: uuid.UUID) -> dict[str, str]:
    """Names of everything a pack can cover, by id."""
    out = {str(s.id): s.name for s in session.scalars(select(Service).where(Service.business_id == business_id, Service.kind == "service"))}
    out |= {str(e.id): e.name for e in session.scalars(select(Event).where(Event.business_id == business_id))}
    out |= {str(t.id): t.name for t in session.scalars(select(Tour).where(Tour.business_id == business_id))}
    return out


ALL = {"service": "All classes & appointments", "event": "All events", "tour": "All tours"}


def _covers(rules: list[dict], names: dict[str, str]) -> list[str]:
    return [ALL[r["kind"]] if r.get("id") is None else names.get(str(r["id"]), "A class that's no longer offered") for r in rules]


def _pack_out(pack: Pack, names: dict[str, str]) -> PackOut:
    return PackOut(**{f: getattr(pack, f) for f in PackOut.model_fields if f not in ("usable", "covers")},
                   usable=packs.usable(pack), covers=_covers(pack.applies_to, names))


def _detail(session: Session, pack: Pack) -> PackDetail:
    history = session.scalars(select(PackEntry).where(PackEntry.pack_id == pack.id).order_by(PackEntry.created_at.desc()))
    return PackDetail(**_pack_out(pack, _names(session, pack.business_id)).model_dump(), history=[EntryOut.model_validate(e) for e in history])


def _plan(session: Session, business_id: uuid.UUID, plan_id: uuid.UUID, active_only: bool = False) -> PackPlan:
    q = select(PackPlan).where(PackPlan.id == plan_id, PackPlan.business_id == business_id)
    plan = session.scalar(q.where(PackPlan.active) if active_only else q)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Class pack not found")
    return plan


def _pack(session: Session, business_id: uuid.UUID, pack_id: uuid.UUID, lock: bool = False) -> Pack:
    q = select(Pack).where(Pack.id == pack_id, Pack.business_id == business_id)
    pack = session.scalar(q.with_for_update() if lock else q)
    if pack is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pack not found")
    return pack


def _customer(session: Session, business_id: uuid.UUID, email: str, name: str | None = None, create: bool = False) -> Customer | None:
    email = email.lower()
    customer = session.scalar(select(Customer).where(Customer.business_id == business_id, Customer.email == email))
    if customer is None and create:
        customer = Customer(business_id=business_id, email=email, display_name=(name or email.split("@")[0]).strip())
        session.add(customer)
        session.flush()
    return customer


def _send(session: Session, business: Business, pack: Pack, background: BackgroundTasks) -> None:
    url = emails.store_url(session, business)
    background.add_task(emails.deliver, emails.pack_email(business.name, url, pack.name, pack.credits_total, pack.expires_at,
                                                          pack.holder_email, pack.holder_name, business.timezone))


# ---------- Dashboard: the packs you sell ----------

@router.get("/businesses/{business_id}/pack-plans", response_model=list[PlanOut])
def list_plans(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[PlanOut]:
    require_member(session, user, business_id)
    sold = dict(session.execute(select(Pack.plan_id, func.count()).where(Pack.business_id == business_id, Pack.source == "sold").group_by(Pack.plan_id)).all())
    plans = session.scalars(select(PackPlan).where(PackPlan.business_id == business_id).order_by(PackPlan.position, PackPlan.created_at))
    return [PlanOut(**PlanOut.model_validate(p).model_dump(exclude={"sold"}), sold=sold.get(p.id, 0)) for p in plans]


@router.get("/businesses/{business_id}/pack-plans/targets", response_model=list[Target])
def targets(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Target]:
    """The classes/services, events and tours a pack can be used for."""
    require_member(session, user, business_id)
    out = [Target(kind="service", id=s.id, name=s.name) for s in session.scalars(
        select(Service).where(Service.business_id == business_id, Service.kind == "service", Service.active).order_by(Service.name))]
    out += [Target(kind="event", id=e.id, name=e.name) for e in session.scalars(select(Event).where(Event.business_id == business_id, Event.active).order_by(Event.name))]
    out += [Target(kind="tour", id=t.id, name=t.name) for t in session.scalars(select(Tour).where(Tour.business_id == business_id, Tour.active).order_by(Tour.name))]
    return out


def _write_plan(plan: PackPlan, data: PlanIn) -> None:
    for f in ("name", "description", "credits", "price_cents", "expires_days", "active", "position"):
        setattr(plan, f, getattr(data, f))
    plan.name, plan.description = data.name.strip(), data.description.strip()
    plan.applies_to = [{"kind": r.kind, "id": str(r.id) if r.id else None} for r in data.applies_to]


@router.post("/businesses/{business_id}/pack-plans", status_code=status.HTTP_201_CREATED, response_model=PlanOut)
def create_plan(business_id: uuid.UUID, data: PlanIn, user: CurrentUser, session: SessionDep) -> PlanOut:
    require_member(session, user, business_id, minimum_role="admin")
    plan = PackPlan(business_id=business_id)
    _write_plan(plan, data)
    session.add(plan)
    session.commit()
    return PlanOut.model_validate(plan)


@router.put("/businesses/{business_id}/pack-plans/{plan_id}", response_model=PlanOut)
def update_plan(business_id: uuid.UUID, plan_id: uuid.UUID, data: PlanIn, user: CurrentUser, session: SessionDep) -> PlanOut:
    """Changes apply to packs bought from now on; packs already sold keep what they were bought with."""
    require_member(session, user, business_id, minimum_role="admin")
    plan = _plan(session, business_id, plan_id)
    _write_plan(plan, data)
    session.commit()
    return PlanOut.model_validate(plan)


@router.delete("/businesses/{business_id}/pack-plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan(business_id: uuid.UUID, plan_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Stops selling it. Packs customers already have keep working."""
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_plan(session, business_id, plan_id))
    session.commit()


# ---------- Dashboard: customers' packs ----------

@router.get("/businesses/{business_id}/packs", response_model=PacksPage)
def list_packs(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, q: Annotated[str | None, Query(max_length=120)] = None) -> PacksPage:
    """Customers' packs, newest first; `q` finds a name or email."""
    require_member(session, user, business_id)
    query = select(Pack).where(Pack.business_id == business_id)
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        query = query.where(or_(func.lower(Pack.holder_name).like(like), Pack.holder_email.like(like)))
    found = list(session.scalars(query.order_by(Pack.created_at.desc()).limit(500)))
    live = (Pack.status == "active") & (Pack.credits_left > 0) & (or_(Pack.expires_at.is_(None), Pack.expires_at > datetime.now(UTC)))
    outstanding, sold, active = session.execute(
        select(func.coalesce(func.sum(Pack.credits_left).filter(live), 0),
               func.coalesce(func.sum(Pack.price_cents).filter(Pack.source == "sold"), 0),
               func.count().filter(live)).where(Pack.business_id == business_id)
    ).one()
    names = _names(session, business_id)
    return PacksPage(packs=[_pack_out(p, names) for p in found], credits_outstanding=outstanding, sold_cents=sold, active=active)


@router.get("/businesses/{business_id}/packs/{pack_id}", response_model=PackDetail)
def pack_detail(business_id: uuid.UUID, pack_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> PackDetail:
    require_member(session, user, business_id)
    return _detail(session, _pack(session, business_id, pack_id))


@router.post("/businesses/{business_id}/packs", status_code=status.HTTP_201_CREATED, response_model=PackDetail)
def give_pack(business_id: uuid.UUID, data: GiveIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> PackDetail:
    """Adds a pack to a customer's account: sold at the counter (cash or another card machine),
    or given (a prize, a make-good). The customer can then use it online too. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    plan = _plan(session, business_id, data.plan_id)
    customer = _customer(session, business_id, str(data.email), data.name, create=True)
    assert customer is not None
    pack = packs.issue(session, business_id, plan, customer_id=customer.id, name=data.name.strip(), email=str(data.email),
                       source="sold" if data.paid_in_person else "issued",
                       ref="Sold in person" if data.paid_in_person else "Given by the team", by=user.email)
    session.commit()
    _send(session, business, pack, background)
    return _detail(session, pack)


@router.post("/businesses/{business_id}/packs/{pack_id}/use", response_model=PackDetail)
def use_in_person(business_id: uuid.UUID, pack_id: uuid.UUID, data: ChangeIn, user: CurrentUser, session: SessionDep) -> PackDetail:
    """Takes credits off for a walk-in (anyone on the team)."""
    require_member(session, user, business_id)
    if data.credits <= 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter how many credits to use")
    pack = _pack(session, business_id, pack_id, lock=True)
    if not packs.usable(pack):
        raise HTTPException(status.HTTP_409_CONFLICT, "This pack has expired or is switched off" if pack.credits_left else "This pack has no credits left")
    packs.adjust(session, pack, -data.credits, "use", (data.note or "").strip() or "Walk-in", user.email)
    session.commit()
    return _detail(session, pack)


@router.post("/businesses/{business_id}/packs/{pack_id}/adjust", response_model=PackDetail)
def adjust_credits(business_id: uuid.UUID, pack_id: uuid.UUID, data: ChangeIn, user: CurrentUser, session: SessionDep) -> PackDetail:
    """Adds or removes credits, with a reason. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    if data.credits == 0 or not (data.note or "").strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter a number of credits and a reason")
    pack = _pack(session, business_id, pack_id, lock=True)
    packs.adjust(session, pack, data.credits, "adjust", (data.note or "").strip(), user.email)
    session.commit()
    return _detail(session, pack)


class ExtendIn(BaseModel):
    expires_at: datetime | None  # None = never expires


@router.post("/businesses/{business_id}/packs/{pack_id}/expiry", response_model=PackDetail)
def set_expiry(business_id: uuid.UUID, pack_id: uuid.UUID, data: ExtendIn, user: CurrentUser, session: SessionDep) -> PackDetail:
    """Extends (or shortens) a pack, e.g. after an injury. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    pack = _pack(session, business_id, pack_id)
    pack.expires_at = data.expires_at
    session.commit()
    return _detail(session, pack)


@router.post("/businesses/{business_id}/packs/{pack_id}/status", response_model=PackDetail)
def set_status(business_id: uuid.UUID, pack_id: uuid.UUID, data: StatusIn, user: CurrentUser, session: SessionDep) -> PackDetail:
    require_member(session, user, business_id, minimum_role="admin")
    pack = _pack(session, business_id, pack_id)
    pack.status = data.status
    session.commit()
    return _detail(session, pack)


# ---------- Store ----------

class BuyIn(BaseModel):
    plan_id: uuid.UUID
    payment_intent_id: str | None = Field(default=None, max_length=64)


class UsablePack(BaseModel):
    id: uuid.UUID
    name: str
    credits_left: int
    expires_at: datetime | None


def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "packs")
    return business


def _match(plan: PackPlan, email: str) -> str:
    return payments.match_key({"plan": str(plan.id), "price": plan.price_cents, "credits": plan.credits, "email": email.lower()})


def _signed_in(session: Session, business: Business, email: str) -> Customer:
    customer = _customer(session, business.id, email)
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Please create an account at this store first")
    return customer


@router.get("/shop/packs", response_model=list[PublicPlan])
def shop_plans(session: SessionDep, host: HostQuery) -> list[PublicPlan]:
    business = _store(session, host)
    names = _names(session, business.id)
    plans = session.scalars(select(PackPlan).where(PackPlan.business_id == business.id, PackPlan.active).order_by(PackPlan.position, PackPlan.price_cents))
    return [PublicPlan(id=p.id, name=p.name, description=p.description, credits=p.credits, price_cents=p.price_cents,
                       expires_days=p.expires_days, covers=_covers(p.applies_to, names)) for p in plans]


@router.post("/shop/packs/pay", response_model=payments.PaymentStart)
def start_payment(data: BuyIn, email: CustomerEmail, session: SessionDep, host: HostQuery) -> payments.PaymentStart:
    """Step 1 of buying a pack (signed in): starts the card payment on the business's Stripe account."""
    business = _store(session, host)
    _signed_in(session, business, email)
    plan = _plan(session, business.id, data.plan_id, active_only=True)
    return payments.start(session, business, plan.price_cents, email, f"{business.name}: {plan.name}", KIND, _match(plan, email))


@router.post("/shop/packs", status_code=status.HTTP_201_CREATED, response_model=PackOut)
def buy(data: BuyIn, email: CustomerEmail, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> PackOut:
    """Step 2: once the payment is approved, the pack is added to the account and the card charged."""
    business = _store(session, host)
    customer = _signed_in(session, business, email)
    plan = _plan(session, business.id, data.plan_id, active_only=True)
    try:
        card = payments.verify(business, data.payment_intent_id, plan.price_cents, KIND, _match(plan, email))
        if card and session.scalar(select(Pack.id).where(Pack.payment_ref == card.intent_id)):
            raise HTTPException(status.HTTP_409_CONFLICT, payments.ALREADY_USED)
    except HTTPException as problem:
        if problem.detail != payments.ALREADY_USED:
            payments.release(business, data.payment_intent_id)
        raise
    ref = card.intent_id if card else (payments.charge(business_id=business.id, amount_cents=plan.price_cents, email=email) if plan.price_cents else None)
    pack = packs.issue(session, business.id, plan, customer_id=customer.id, name=customer.display_name, email=email, source="sold", ref="Bought online")
    pack.payment_ref = ref
    if card:
        pack.platform_fee_cents = stripe_pay.platform_fee(plan.price_cents, billing.fee_percent(business))
    pack.card_label = payments.capture(session, card, plan.price_cents)
    session.commit()
    _send(session, business, pack, background)
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.pack_sold_alert(business.name, pack.name, pack.holder_name, pack.holder_email, pack.price_cents, team))
    return _pack_out(pack, _names(session, business.id))


@router.get("/shop/packs/mine", response_model=list[PackDetail])
def my_packs(email: CustomerEmail, session: SessionDep, host: HostQuery) -> list[PackDetail]:
    business, _ = business_for_host(session, host)
    customer = _customer(session, business.id, email)
    return [_detail(session, p) for p in packs.customer_packs(session, business.id, customer.id)] if customer else []


@router.get("/shop/packs/usable", response_model=list[UsablePack])
def usable_for(session: SessionDep, host: HostQuery, kind: Literal["service", "event", "tour"], id: uuid.UUID,
               email: MaybeCustomerEmail = None) -> list[UsablePack]:
    """The signed-in customer's packs that can pay for this class, event or tour (empty for guests)."""
    business, _ = business_for_host(session, host)
    customer = _customer(session, business.id, email) if email else None
    if customer is None:
        return []
    return [UsablePack(id=p.id, name=p.name, credits_left=p.credits_left, expires_at=p.expires_at)
            for p in packs.for_use(session, business.id, customer.id, kind, id)]
