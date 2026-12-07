"""Everything KIKI asks Stripe, in one place (easy to test, easy to swap).

Model: Stripe Connect with direct charges. Each business has its own Stripe account (Accounts
v2, "merchant" configuration, Stripe collects fees and carries losses). Customers pay the
business directly; KIKI's cut is an application fee on each payment. Payments are authorized
first and captured once the booking is secured, so a customer is never charged for something
that fell through.
"""

import json
from dataclasses import dataclass

import stripe

from app.config import get_settings


class PaymentError(Exception):
    """Stripe refused or failed (message is safe to show)."""


@dataclass
class AccountStatus:
    ready: bool  # can take card payments
    needs_info: int  # how many details Stripe still needs


@dataclass
class Intent:
    id: str
    client_secret: str | None
    status: str  # requires_payment_method | requires_capture | succeeded | canceled ...
    amount: int
    metadata: dict
    customer: str | None = None  # set when the card was saved for later charges (rental damage)
    payment_method: str | None = None


def enabled() -> bool:
    return bool(get_settings().stripe_secret_key)


def _client() -> stripe.StripeClient:
    return stripe.StripeClient(get_settings().stripe_secret_key)


def _v2(method: str, path: str, **body: object) -> dict:
    client = _client()
    response = client.raw_request(method, path, **body)
    return client.deserialize(response, api_mode="V2").to_dict()  # type: ignore[arg-type]


def _wrap(fn):  # type: ignore[no-untyped-def]
    def inner(*args, **kwargs):  # type: ignore[no-untyped-def]
        try:
            return fn(*args, **kwargs)
        except stripe.StripeError as e:
            raise PaymentError(e.user_message or "The payment couldn't be processed. Please try again.") from e

    return inner


@_wrap
def create_account(email: str, name: str) -> str:
    """A Stripe account for a business (Stripe carries the risk; full Stripe dashboard)."""
    acct = _v2(
        "post", "/v2/core/accounts",
        contact_email=email, display_name=name[:100], dashboard="full",
        identity={"country": "us", "entity_type": "company"},
        configuration={"merchant": {"capabilities": {"card_payments": {"requested": True}}}},
        defaults={"responsibilities": {"fees_collector": "stripe", "losses_collector": "stripe"}},
    )
    return acct["id"]


@_wrap
def onboarding_link(account_id: str, refresh_url: str, return_url: str) -> str:
    """Stripe's own secure form where the business enters its details and bank account."""
    return _client().v1.account_links.create(
        params={"account": account_id, "refresh_url": refresh_url, "return_url": return_url, "type": "account_onboarding"}
    ).url


@_wrap
def account_status(account_id: str) -> AccountStatus:
    acct = _v2("get", f"/v2/core/accounts/{account_id}", include=["configuration.merchant", "requirements"])
    cap = ((acct.get("configuration") or {}).get("merchant") or {}).get("capabilities", {}).get("card_payments", {})
    entries = ((acct.get("requirements") or {}).get("entries")) or []
    # Only what the owner must still provide; entries awaiting Stripe are just being verified.
    yours = [e for e in entries if e.get("awaiting_action_from") != "stripe"]
    return AccountStatus(ready=cap.get("status") == "active", needs_info=len(yours))


def public_host(hostname: str) -> bool:
    """Apple and Google can only check real web addresses, not local ones."""
    return "." in hostname and not hostname.endswith((".localhost", ".local", ".test")) and hostname != "localhost"


@_wrap
def register_domain(account_id: str, hostname: str) -> bool:
    """Registers a store address on the business's account so Apple Pay / Google Pay appear there
    (direct charges: wallets are checked against the connected account). Safe to repeat."""
    found = _client().v1.payment_method_domains.list({"domain_name": hostname, "limit": 1}, {"stripe_account": account_id})
    pmd = found.data[0] if found.data else _client().v1.payment_method_domains.create({"domain_name": hostname}, {"stripe_account": account_id})
    if pmd.apple_pay.status != "active":
        pmd = _client().v1.payment_method_domains.validate(pmd.id, options={"stripe_account": account_id})
    return pmd.enabled


@_wrap
def balance(account_id: str) -> tuple[int, int]:
    """(available, on its way) in cents (USD)."""
    b = _client().v1.balance.retrieve(options={"stripe_account": account_id})
    usd = lambda items: sum(x.amount for x in items if x.currency == "usd")  # noqa: E731
    return usd(b.available), usd(b.pending)


def _intent(pi: stripe.PaymentIntent) -> Intent:
    def ref(x) -> str | None:  # type: ignore[no-untyped-def]
        return x if isinstance(x, str) or x is None else x.id

    return Intent(id=pi.id, client_secret=pi.client_secret, status=pi.status, amount=pi.amount, metadata=pi.metadata.to_dict(),
                  customer=ref(getattr(pi, "customer", None)), payment_method=ref(getattr(pi, "payment_method", None)))


@_wrap
def create_intent(account_id: str, amount: int, fee: int, email: str, description: str, metadata: dict, save_card: bool = False) -> Intent:
    """An authorization-only payment on the business's account (captured once the booking is secured).
    `save_card` also keeps the card on file with Stripe (for a rental's damage deposit)."""
    params: dict = {
        "amount": amount, "currency": "usd", "capture_method": "manual", "application_fee_amount": fee,
        "automatic_payment_methods": {"enabled": True}, "receipt_email": email, "description": description[:500],
        "metadata": {k: (v if isinstance(v, str) else json.dumps(v))[:500] for k, v in metadata.items()},
    }
    if save_card:
        customer = _client().v1.customers.create({"email": email}, {"stripe_account": account_id})
        params |= {"customer": customer.id, "setup_future_usage": "off_session"}
    pi = _client().v1.payment_intents.create(params=params, options={"stripe_account": account_id})
    return _intent(pi)


@_wrap
def charge_saved(account_id: str, customer: str, payment_method: str, amount: int, fee: int, description: str, metadata: dict, key: str | None = None) -> Intent:
    """Charges a card saved earlier, without the customer present (e.g. damage to a rental).
    `key` makes a retry harmless (idempotent)."""
    pi = _client().v1.payment_intents.create(
        params={
            "amount": amount, "currency": "usd", "customer": customer, "payment_method": payment_method, "off_session": True, "confirm": True,
            "application_fee_amount": fee, "description": description[:500], "metadata": {k: str(v)[:500] for k, v in metadata.items()},
        },
        options={"stripe_account": account_id, **({"idempotency_key": f"saved-{key}"} if key else {})},
    )
    return _intent(pi)


@_wrap
def get_intent(account_id: str, intent_id: str) -> Intent:
    return _intent(_client().v1.payment_intents.retrieve(intent_id, options={"stripe_account": account_id}))


@_wrap
def capture(account_id: str, intent_id: str) -> str | None:
    """Charges an authorization. Safe to repeat (idempotent). Returns which card paid."""
    pi = _client().v1.payment_intents.capture(intent_id, {"expand": ["latest_charge"]},
                                              options={"stripe_account": account_id, "idempotency_key": f"capture-{intent_id}"})
    return _label(pi.latest_charge)


def _label(charge) -> str | None:  # type: ignore[no-untyped-def]
    """'Visa •••• 4242', 'Apple Pay (Visa •••• 4242)', 'Cash App Pay'... from a charge."""
    try:
        d = charge.payment_method_details
        kind = d.type
        card = getattr(d, kind, None) if kind in ("card", "card_present", "interac_present") else None
        if card is not None:
            text = f"{str(card.brand or 'Card').replace('_', ' ').title().replace('Amex', 'American Express')} •••• {card.last4}"
            wallet = getattr(card, "wallet", None)
            if wallet is not None and getattr(wallet, "type", None):
                text = f"{wallet.type.replace('_', ' ').title()} ({text})"
            return text[:40]
        return {"cashapp": "Cash App Pay", "klarna": "Klarna", "link": "Link", "amazon_pay": "Amazon Pay", "us_bank_account": "Bank account",
                "affirm": "Affirm", "afterpay_clearpay": "Afterpay"}.get(kind, kind.replace("_", " ").title())[:40]
    except Exception:  # noqa: BLE001 - a label is nice to have, never worth failing a payment over
        return None


@_wrap
def card_label(account_id: str, intent_id: str) -> str | None:
    """Which card paid a payment that's already been charged (e.g. on a card reader)."""
    pi = _client().v1.payment_intents.retrieve(intent_id, {"expand": ["latest_charge"]}, options={"stripe_account": account_id})
    return _label(pi.latest_charge)


@_wrap
def release(account_id: str, intent_id: str) -> None:
    """Cancels an authorization: the hold disappears from the customer's card."""
    _client().v1.payment_intents.cancel(intent_id, options={"stripe_account": account_id})


@_wrap
def refund(account_id: str, intent_id: str, amount: int | None = None, key: str | None = None) -> None:
    """Refunds the customer (in full, or `amount` cents); KIKI's share of the fee goes back too.
    `key` makes a retry of the same refund harmless (idempotent)."""
    params: dict = {"payment_intent": intent_id, "refund_application_fee": True}
    if amount is not None:
        params["amount"] = amount
    _client().v1.refunds.create(params=params, options={"stripe_account": account_id, "idempotency_key": f"refund-{intent_id}-{key or 'full'}"})


def platform_fee(amount: int, percent: float | None = None) -> int:
    """KIKI's cut of a sale (each plan has its own percent)."""
    return round(amount * (get_settings().platform_fee_percent if percent is None else percent) / 100)


# ---------- Memberships: subscriptions on the business's own account ----------

@_wrap
def member_price(account_id: str, name: str, amount: int, interval: str) -> str:
    """A recurring price (and its product) on the business's account."""
    price = _client().v1.prices.create(
        {"currency": "usd", "unit_amount": amount, "recurring": {"interval": interval}, "product_data": {"name": name[:250]}},
        {"stripe_account": account_id},
    )
    return price.id


@_wrap
def member_checkout(account_id: str, price_id: str, email: str, fee_percent: float, success_url: str, cancel_url: str, metadata: dict) -> tuple[str, str]:
    """Stripe Checkout for a membership; the business is paid, KIKI's cut is an application fee. -> (id, url)"""
    sub: dict = {"metadata": metadata}
    if fee_percent > 0:
        sub["application_fee_percent"] = fee_percent
    session = _client().v1.checkout.sessions.create(
        {"mode": "subscription", "line_items": [{"price": price_id, "quantity": 1}], "customer_email": email,
         "subscription_data": sub, "metadata": metadata, "success_url": success_url, "cancel_url": cancel_url},
        {"stripe_account": account_id},
    )
    return session.id, session.url


@_wrap
def member_checkout_result(account_id: str, checkout_id: str) -> tuple[str, str | None, str | None]:
    """(status, subscription id, customer id) of a membership checkout."""
    s = _client().v1.checkout.sessions.retrieve(checkout_id, options={"stripe_account": account_id})
    sub = s.subscription if isinstance(s.subscription, str) or s.subscription is None else s.subscription.id
    cust = s.customer if isinstance(s.customer, str) or s.customer is None else s.customer.id
    return s.status, sub, cust


@_wrap
def member_subscription(account_id: str, subscription_id: str) -> dict:
    return _client().v1.subscriptions.retrieve(subscription_id, options={"stripe_account": account_id}).to_dict()


@_wrap
def member_set_cancel(account_id: str, subscription_id: str, at_period_end: bool) -> dict:
    """Cancel at the end of the paid period (or undo that)."""
    return _client().v1.subscriptions.update(subscription_id, {"cancel_at_period_end": at_period_end}, {"stripe_account": account_id}).to_dict()


@_wrap
def member_cancel_now(account_id: str, subscription_id: str) -> dict:
    return _client().v1.subscriptions.cancel(subscription_id, options={"stripe_account": account_id}).to_dict()


# ---------- In person: Stripe Terminal card readers (on the business's account) ----------

@_wrap
def terminal_location(account_id: str, name: str, address: dict) -> str:
    return _client().v1.terminal.locations.create({"display_name": name[:100], "address": address}, {"stripe_account": account_id}).id


@_wrap
def register_reader(account_id: str, code: str, label: str, location: str) -> dict:
    """Pairs a reader using the code it shows on screen ("simulated-wpe" = Stripe's test reader)."""
    r = _client().v1.terminal.readers.create({"registration_code": code, "label": label[:100], "location": location}, {"stripe_account": account_id})
    return {"id": r.id, "label": r.label, "status": r.status, "device_type": r.device_type}


@_wrap
def list_readers(account_id: str) -> list[dict]:
    found = _client().v1.terminal.readers.list({"limit": 100}, {"stripe_account": account_id}).data
    return [{"id": r.id, "label": r.label, "status": r.status, "device_type": r.device_type} for r in found]


@_wrap
def delete_reader(account_id: str, reader_id: str) -> None:
    _client().v1.terminal.readers.delete(reader_id, options={"stripe_account": account_id})


@_wrap
def charge_on_reader(account_id: str, reader_id: str, amount: int, fee: int, description: str, metadata: dict, key: str | None = None) -> str:
    """Sends a card-present payment to the reader (the customer taps, inserts or swipes). Returns its id.
    `key` makes a retry harmless (one payment per order attempt)."""
    pi = _client().v1.payment_intents.create(
        {"amount": amount, "currency": "usd", "allowed_payment_method_types": ["card_present"], "capture_method": "automatic",
         "application_fee_amount": fee, "description": description[:500], "metadata": {k: str(v)[:500] for k, v in metadata.items()}},
        {"stripe_account": account_id, **({"idempotency_key": f"reader-{key}"} if key else {})},
    )
    _client().v1.terminal.readers.process_payment_intent(reader_id, {"payment_intent": pi.id}, {"stripe_account": account_id})
    return pi.id


@_wrap
def reader_payment(account_id: str, reader_id: str, intent_id: str) -> tuple[str, str | None]:
    """('succeeded' | 'waiting' | 'failed', reason) for a payment sent to a reader."""
    pi = _client().v1.payment_intents.retrieve(intent_id, options={"stripe_account": account_id})
    if pi.status == "succeeded":
        return "succeeded", None
    reader = _client().v1.terminal.readers.retrieve(reader_id, options={"stripe_account": account_id})
    action = reader.action
    if action and action.status == "failed":
        return "failed", action.failure_message or "The card was declined"
    return "waiting", None


@_wrap
def stop_reader(account_id: str, reader_id: str, intent_id: str | None) -> None:
    try:
        _client().v1.terminal.readers.cancel_action(reader_id, options={"stripe_account": account_id})
    except stripe.StripeError:
        pass
    if intent_id:
        try:
            _client().v1.payment_intents.cancel(intent_id, options={"stripe_account": account_id})
        except stripe.StripeError:
            pass


@_wrap
def simulate_tap(account_id: str, reader_id: str) -> None:
    """Test mode only: a card is tapped on Stripe's simulated reader."""
    _client().v1.test_helpers.terminal.readers.present_payment_method(reader_id, options={"stripe_account": account_id})


@_wrap
def payouts(account_id: str, limit: int = 10) -> list[dict]:
    """Recent and upcoming payouts to the business's bank: amount, when it arrives, and its status."""
    found = _client().v1.payouts.list({"limit": limit}, {"stripe_account": account_id}).data
    return [{"id": p.id, "amount_cents": p.amount, "arrival_date": p.arrival_date, "status": p.status} for p in found if p.currency == "usd"]
