"use client";

import { SmsOptIn } from "@/components/reminders/sms-opt-in";
import { GuestListJoin } from "@/components/events/guest-lists";
import { PackChoice, useUsablePacks } from "@/components/packs/store-packs";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { GiftCodeField, type AppliedGift } from "@/components/gift-cards/gift-code-field";
import { DiscountCode, codeOff, type AppliedCode } from "@/components/shop/discount-code";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import { LiveCalendar } from "@/components/tours/live-calendar";
import { JoinWaitlist } from "@/components/waitlist/join-waitlist";
import { dayIn, timeIn } from "@/lib/when";
import { ErrorNote, inputClass } from "@/components/ui";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Customer, PublicEvent, TicketOrder, TourDetail } from "@/lib/types";

const REFRESH_SECONDS = 30;

/** Pick a departure and how many of each ticket, enter details, then pay by card
 *  (on the business's own Stripe account; local test mode when it has none yet). */
/** An event in the shape the picker uses (events are always booked instantly, never live). */
export function eventAsDetail(e: PublicEvent): TourDetail {
  return {
    ...e, itinerary: [], meeting_point: null, includes: [], excludes: [], bring: [], languages: [], difficulty: null,
    operator_name: null, booking_mode: "instant", confirm_hours: 0, next_departure: e.next_date, departures: e.dates, live_status: null,
  };
}

export function TicketPicker({ tour: start, event, host, base, timeZone, giftCards = false, packs = false, waitlist: waitlistOn = false, taxPercent = 0 }: { tour?: TourDetail; event?: PublicEvent; host: string; base: string; timeZone: string; giftCards?: boolean; packs?: boolean; waitlist?: boolean; taxPercent?: number }) {
  const initial = start ?? eventAsDetail(event!);
  const load = () => (event ? shopApi<PublicEvent>(host, `/events/${initial.id}`).then(eventAsDetail) : shopApi<TourDetail>(host, `/tours/${initial.id}`));
  const router = useRouter();
  const customer = useCustomerEmail(host);
  const [tour, setTour] = useState(initial);
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [departureId, setDepartureId] = useState(initial.departures.find((d) => d.left > 0)?.id);

  // Keep seats current while the page is open (live tours ask the operator each time).
  useEffect(() => {
    const refresh = setInterval(() => {
      load().then((fresh) => {
        setTour(fresh);
        setUpdatedAt(Date.now());
      }, () => {});
    }, REFRESH_SECONDS * 1000);
    const tick = setInterval(() => setNow(Date.now()), 5000);
    return () => {
      clearInterval(refresh);
      clearInterval(tick);
    };
    // `load` only depends on host and the id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, initial.id]);
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries(tour.ticket_types.map((t, i) => [t.name, i === 0 ? 1 : 0])));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [smsOk, setSmsOk] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState<PaymentStart>();
  const [gift, setGift] = useState<AppliedGift>();
  const [discount, setDiscount] = useState<AppliedCode | null>(null);
  // Class packs pay for a whole booking (one credit per ticket); not for live partner tours.
  const usablePacks = useUsablePacks(host, event ? "event" : "tour", initial.id, packs && !initial.live_status);
  const [packId, setPackId] = useState<string | null>(null);

  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then((c) => {
      setName((n) => n || c.display_name);
      setEmail((e) => e || c.email);
    }, () => {});
  }, [customer, host]);

  // Back from a payment method that left the page: finish the booking that was paid for.
  useEffect(() => {
    const back = resumedPayment();
    if (!back) return;
    const body = JSON.stringify({ ...JSON.parse(back.saved), payment_intent_id: back.intentId });
    shopApi<{ order: TicketOrder; access_key: string }>(host, "/tickets", { method: "POST", customer, body }).then(
      (placed) => router.push(`${base}/ticket/${placed.order.id}?key=${encodeURIComponent(placed.access_key)}`),
      (err: Error) => setError(err.message),
    );
  }, [base, customer, host, router]);

  const departure = tour.departures.find((d) => d.id === departureId);
  // If seats dropped while choosing (the calendar refreshes), never ask for more than are left.
  const chosen: Record<string, number> = Object.fromEntries(
    tour.ticket_types.map((t) => [t.name, Math.min(counts[t.name] ?? 0, departure ? (departure.left_by_type[t.name] ?? departure.left) : 0)]),
  );
  const quantity = Object.values(chosen).reduce((a, b) => a + b, 0);
  const listPrice = tour.ticket_types.reduce((sum, t) => sum + (chosen[t.name] ?? 0) * t.price_cents, 0);
  const codesOk = !tour.live_status && tour.booking_mode !== "live"; // live operator tours don't take codes
  const off = packId || !codesOk ? 0 : codeOff(listPrice, discount);
  const beforeTax = listPrice - off;
  const taxCents = Math.round((beforeTax * taxPercent) / 100);
  const total = beforeTax + taxCents;
  const secondsAgo = Math.max(0, Math.round((now - updatedAt) / 1000));

  // Waitlists are for our own dates (not live partner tours) that are still ahead.
  const waitlist = waitlistOn && !tour.live_status && tour.booking_mode !== "live";
  if (!tour.departures.some((d) => d.left > 0) && !(waitlist && tour.departures.length)) {
    return (
      <p className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
        {tour.live_status === "down"
          ? `We can't reach ${tour.operator_name ?? "the operator"}'s booking system right now. Please try again in a few minutes.`
          : tour.departures.length ? "Every date is sold out right now. Check back soon." : "No dates are open right now. Check back soon."}
      </p>
    );
  }

  function checkout(paymentIntentId: string | null = null) {
    return JSON.stringify({
      session_id: departure!.id,
      tour_id: tour.live_status ? tour.id : null,
      lines: Object.entries(chosen).map(([type, q]) => ({ type, quantity: q })),
      name,
      email,
      phone: phone.trim() || null,
      sms_ok: smsOk,
      notes: notes.trim() || null,
      payment_intent_id: paymentIntentId,
      gift_code: packId ? null : gift?.code ?? null,
      discount_code: packId || !codesOk ? null : discount?.code ?? null,
      pack_id: packId,
    });
  }

  function refreshSeats() {
    load().then((fresh) => {
      setTour(fresh);
      setUpdatedAt(Date.now());
    }, () => {});
  }

  // Books it; with a card, only after the card is approved. Errors are shown by the caller.
  async function place(body: string) {
    try {
      const placed = await shopApi<{ order: TicketOrder; access_key: string }>(host, "/tickets", { method: "POST", customer, body });
      router.push(`${base}/ticket/${placed.order.id}?key=${encodeURIComponent(placed.access_key)}`);
    } catch (err) {
      refreshSeats(); // show what's really left
      throw err;
    }
  }

  // Step 1: check seats and price, and start the payment if one is needed.
  async function book(e: FormEvent) {
    e.preventDefault();
    if (!departure) return;
    setBusy(true);
    setError(undefined);
    try {
      const start = await shopApi<PaymentStart>(host, "/tickets/pay", { method: "POST", customer, body: checkout() });
      if (start.required) {
        setPayment(start);
        setBusy(false);
      } else {
        await place(checkout());
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      refreshSeats();
    }
  }

  const action = tour.booking_mode === "request" ? "Request to book" : "Pay";
  if (payment && departure) {
    return (
      <div className="space-y-4 rounded-2xl p-5 ring-1 ring-slate-200">
        <div className="text-sm">
          <p className="font-semibold text-slate-900">{tour.name}</p>
          <p className="text-slate-500">
            {new Date(departure.starts_at).toLocaleString(undefined, { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ·{" "}
            {Object.entries(chosen).filter(([, q]) => q > 0).map(([t, q]) => `${q} ${t}`).join(", ")}
          </p>
        </div>
        <CardStep start={payment} label={action} onAuthorized={(id) => place(checkout(id))} onBack={() => setPayment(undefined)} resume={checkout()} />
        {tour.booking_mode === "request" && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-center text-xs text-slate-600">
            Your card is held, not charged. You&apos;re only charged if {tour.operator_name ?? "the operator"} confirms within {tour.confirm_hours} hours.
          </p>
        )}
      </div>
    );
  }

  const left = (type: string) => departure?.left_by_type[type] ?? 0;
  return (
    <form onSubmit={book} className="space-y-5 rounded-2xl p-5 ring-1 ring-slate-200">
      <p className="flex items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-2 font-medium text-green-700">
          <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-green-400 opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-green-600" /></span>
          {tour.live_status === "ok" ? `Live availability${tour.operator_name ? ` from ${tour.operator_name}` : ""}` : "Live availability"}
        </span>
        <span className="text-slate-400">{secondsAgo < 10 ? "updated just now" : `updated ${secondsAgo}s ago`}</span>
      </p>
      {tour.live_status === "down" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Live availability is briefly unavailable. You can still request a spot and we&apos;ll confirm it.</p>
      )}
      <LiveCalendar
        departures={tour.departures}
        timeZone={timeZone}
        selectedId={departureId}
        onSelect={(id) => {
          setDepartureId(id);
          setError(undefined);
        }}
        waitlist={waitlist}
      />
      {departure?.classes && (
        <p className="rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
          A {departure.classes}-class course: {dayIn(departure.starts_at, timeZone)} to {dayIn(departure.last_at!, timeZone)} at {timeIn(departure.starts_at, timeZone)}. You enrol once for every class.
        </p>
      )}
      {event && departure && <GuestListJoin key={`gl${departure.id}`} host={host} sessionId={departure.id} />}
      {waitlist && departure && departure.left === 0 ? (
        <JoinWaitlist key={departure.id} host={host} target={{ sessionId: departure.id }} maxParty={tour.max_per_order}
          what={`${tour.name}, ${dayIn(departure.starts_at, timeZone)} at ${timeIn(departure.starts_at, timeZone)},`} />
      ) : departure && departure.left === 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">That time just sold out. Please choose another.</p>
      )}
      {!(waitlist && departure?.left === 0) && (<>
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-900">Tickets</p>
        {tour.ticket_types.map((t) => (
          <div key={t.name} className="flex items-center justify-between gap-3 text-sm">
            <span>
              {t.name} <span className="text-slate-500">{t.price_cents ? money(t.price_cents) : "Free"}{t.guests ? " deposit" : ""}</span>
              {t.guests && (
                <span className="block text-xs text-slate-500">
                  Table for up to {t.guests}{t.min_spend_cents ? ` · ${money(t.min_spend_cents)} minimum spend (your deposit counts)` : ""}{t.description ? ` · ${t.description}` : ""}
                </span>
              )}
            </span>
            <span className="flex items-center rounded-lg ring-1 ring-slate-300">
              <button type="button" aria-label={`Fewer ${t.name}`} onClick={() => setCounts({ ...chosen, [t.name]: Math.max(0, (chosen[t.name] ?? 0) - 1) })} className="size-8">−</button>
              <span className="w-6 text-center font-semibold">{chosen[t.name] ?? 0}</span>
              <button
                type="button"
                aria-label={`More ${t.name}`}
                disabled={(chosen[t.name] ?? 0) >= left(t.name) || quantity >= tour.max_per_order}
                onClick={() => setCounts({ ...chosen, [t.name]: (chosen[t.name] ?? 0) + 1 })}
                className="size-8 disabled:text-slate-300"
              >
                +
              </button>
            </span>
          </div>
        ))}
      </div>
      {quantity > 0 && (
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <input required maxLength={120} autoComplete="name" placeholder="Lead traveler's name" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          <input required type="email" autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          <input type="tel" pattern="[0-9+()\-. ]{5,40}" autoComplete="tel" placeholder="Phone (for day-of updates)" aria-label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
          <SmsOptIn phone={phone} checked={smsOk} onChange={setSmsOk} />
          <input maxLength={1000} placeholder="Allergies, accessibility, questions (optional)" aria-label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </div>
      )}
      {quantity > 0 && <PackChoice packs={usablePacks} value={packId} onChange={setPackId} needed={quantity} />}
      {codesOk && quantity > 0 && listPrice > 0 && !packId && <DiscountCode host={host} kind="tickets" value={discount} onChange={setDiscount} />}
      {off > 0 && <p className="text-sm text-emerald-700">{discount?.code}: -{money(off)}</p>}
      {giftCards && quantity > 0 && total > 0 && !packId && <GiftCodeField host={host} total={total} gift={gift} onChange={setGift} />}
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={busy || quantity === 0 || !departure || departure.left === 0} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
        {busy ? "One moment…" : !quantity ? "Choose tickets" : packId
          ? `Book with my class pack · ${quantity} ${quantity === 1 ? "credit" : "credits"}`
          : `Continue · ${quantity} ${quantity === 1 ? "ticket" : "tickets"} · ${money(total - (gift ? Math.min(gift.balance_cents, total) : 0))}${taxCents ? " incl. tax" : ""}`}
      </button>
      </>)}
      {tour.booking_mode === "request" && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-center text-xs text-slate-600">
          We confirm your spots with {tour.operator_name ?? "the operator"} within {tour.confirm_hours} hours. You&apos;re only charged if it&apos;s confirmed.
        </p>
      )}
      <p className="text-center text-xs text-slate-400">
        {tour.cancel_hours < 0 ? "All sales final" : `Free cancellation up to ${tour.cancel_hours} hours before`}
      </p>
    </form>
  );
}
