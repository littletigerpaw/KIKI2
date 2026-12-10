"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PackChoice, useUsablePacks } from "@/components/packs/store-packs";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import { ErrorNote, Loading } from "@/components/ui";
import type { WaitlistSpot } from "@/components/waitlist/join-waitlist";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Booking, TicketOrder } from "@/lib/types";
import { dayIn, timeIn } from "@/lib/when";
import { confirmAction } from "@/lib/dialog";

/** A waitlist spot from its private link: place in line, or claim the spot being held. */
export function WaitlistPage({ host, base, token, taxPercent, packsOn }: { host: string; base: string; token: string; taxPercent: number; packsOn: boolean }) {
  const [spot, setSpot] = useState<WaitlistSpot>();
  const [error, setError] = useState<string>();
  const [booked, setBooked] = useState<Booking>();

  useEffect(() => {
    shopApi<WaitlistSpot>(host, `/waitlist/${encodeURIComponent(token)}`).then(setSpot, (e: Error) => setError(e.message));
  }, [host, token]);

  async function leave() {
    if (!(await confirmAction(spot?.status === "offered" ? "Pass this spot to the next person?" : "Leave the waitlist?"))) return;
    shopApi<WaitlistSpot>(host, `/waitlist/${encodeURIComponent(token)}/leave`, { method: "POST" }).then(setSpot, (e: Error) => setError(e.message));
  }

  if (!spot) return <div className="py-24">{error ? <ErrorNote>{error}</ErrorNote> : <Loading />}</div>;
  const when = `${dayIn(spot.starts_at, spot.timezone)} at ${timeIn(spot.starts_at, spot.timezone)}`;

  if (booked) {
    return (
      <Box title="You're booked!" sub={`${spot.label}, ${when}`}>
        <p className="text-sm text-slate-600">
          A confirmation is on its way to {booked.email}.
          {booked.pack_credits > 0 ? " Paid with your class pack."
            : booked.paid_cents >= booked.price_cents && booked.paid_cents > 0 ? ` Paid ${money(booked.paid_cents)}.`
              : booked.paid_cents > 0 ? ` Deposit of ${money(booked.paid_cents)} paid; ${money(booked.price_cents - booked.paid_cents)} at your visit.`
                : booked.price_cents > 0 ? ` ${money(booked.price_cents)}, paid at your visit.` : ""}
        </p>
      </Box>
    );
  }
  return (
    <Box title={spot.label} sub={`${when}${spot.party_size > 1 ? ` · ${spot.party_size} people` : ""}`}>
      {spot.status === "waiting" && (
        <>
          <p className="text-lg font-semibold text-slate-900">You&apos;re #{spot.place} on the waitlist</p>
          <p className="mt-1 text-sm text-slate-600">If a spot opens, we&apos;ll email {spot.email} and hold it for you for a few hours.</p>
          <button onClick={leave} className="mt-6 text-sm font-medium text-slate-500 hover:text-slate-800">Leave the waitlist</button>
        </>
      )}
      {spot.status === "offered" && spot.offer_expires_at && (
        <>
          <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-900">
            <span className="font-semibold">A spot opened for you!</span> We&apos;re holding it until {timeIn(spot.offer_expires_at, spot.timezone)} on{" "}
            {dayIn(spot.offer_expires_at, spot.timezone)}.
          </p>
          {spot.kind === "class"
            ? <ClaimClass host={host} spot={spot} packsOn={packsOn} onBooked={setBooked} />
            : <ClaimTickets host={host} base={base} spot={spot} taxPercent={taxPercent} packsOn={packsOn} />}
          <button onClick={leave} className="mt-4 text-sm font-medium text-slate-500 hover:text-slate-800">I can&apos;t make it: pass it on</button>
        </>
      )}
      {spot.status === "booked" && <p className="text-slate-700">You booked this spot. See you there!</p>}
      {spot.status === "expired" && <p className="text-slate-700">This waitlist has ended{spot.offer_expires_at ? ": the spot wasn't claimed in time and went to the next person" : ""}.</p>}
      {(spot.status === "left" || spot.status === "removed") && <p className="text-slate-700">You&apos;re no longer on this waitlist.</p>}
      <ErrorNote>{error}</ErrorNote>
    </Box>
  );
}

function Box({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-16">
      <p className="text-sm text-slate-500">Waitlist</p>
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      <p className="mb-6 text-slate-600">{sub}</p>
      {children}
    </div>
  );
}

function ClaimClass({ host, spot, packsOn, onBooked }: { host: string; spot: WaitlistSpot; packsOn: boolean; onBooked: (b: Booking) => void }) {
  const customer = useCustomerEmail(host);
  const usable = useUsablePacks(host, "service", spot.service_id ?? undefined, packsOn);
  const [packId, setPackId] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState<PaymentStart>();
  const bookPath = `/waitlist/${encodeURIComponent(spot.token)}/book`;
  const body = (intent: string | null = null) => JSON.stringify({ pack_id: packId, payment_intent_id: intent });

  useEffect(() => {
    // Back from a bank's approval page: finish claiming the spot.
    const back = resumedPayment();
    if (back) {
      shopApi<Booking>(host, bookPath, { method: "POST", customer, body: JSON.stringify({ ...JSON.parse(back.saved), payment_intent_id: back.intentId }) })
        .then(onBooked, (e: Error) => setError(e.message));
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const price = (spot.price_cents ?? 0) * spot.party_size;
  const payNow = packId ? 0 : spot.pay_now_cents;

  async function claim() {
    setBusy(true);
    setError(undefined);
    try {
      if (payNow > 0) {
        const p = await shopApi<PaymentStart>(host, `/waitlist/${encodeURIComponent(spot.token)}/pay`, { method: "POST", customer, body: body() });
        if (p.required) {
          setPayment(p);
          setBusy(false);
          return;
        }
      }
      onBooked(await shopApi<Booking>(host, bookPath, { method: "POST", customer, body: body() }));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (payment) {
    return (
      <div className="mt-6 space-y-3">
        <p className="text-sm text-slate-600">{payNow < price ? `Deposit ${money(payNow)} now, ${money(price - payNow)} at your visit.` : `${money(payNow)} to book your spot.`}</p>
        <CardStep start={payment} label={payNow < price ? "Pay deposit" : "Pay and book"}
          onAuthorized={(id) => shopApi<Booking>(host, bookPath, { method: "POST", customer, body: body(id) }).then(onBooked, (e: Error) => { setPayment(undefined); setError(e.message); })}
          onBack={() => setPayment(undefined)} resume={body()} />
      </div>
    );
  }
  return (
    <div className="mt-6 space-y-4">
      <PackChoice packs={usable} value={packId} onChange={setPackId} needed={spot.party_size} />
      <ErrorNote>{error}</ErrorNote>
      <button onClick={claim} disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
        {busy ? "Booking…" : packId ? "Book my spot with my class pack"
          : payNow > 0 ? `Book my spot · pay ${money(payNow)}${payNow < price ? " deposit" : ""}`
            : `Book my spot${price ? ` · ${money(price)} at your visit` : ""}`}
      </button>
    </div>
  );
}

function ClaimTickets({ host, base, spot, taxPercent, packsOn }: { host: string; base: string; spot: WaitlistSpot; taxPercent: number; packsOn: boolean }) {
  const router = useRouter();
  const customer = useCustomerEmail(host);
  const usable = useUsablePacks(host, spot.parent_kind ?? "event", spot.parent_id ?? undefined, packsOn);
  const [packId, setPackId] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>(() => ({ [spot.ticket_types[0]?.name ?? ""]: spot.party_size }));
  const [payment, setPayment] = useState<PaymentStart>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const quantity = Object.values(counts).reduce((a, b) => a + b, 0);
  const base_ = spot.ticket_types.reduce((sum, t) => sum + (counts[t.name] ?? 0) * t.price_cents, 0);
  const total = base_ + Math.round((base_ * taxPercent) / 100);

  const body = (intent: string | null = null) => JSON.stringify({
    session_id: spot.session_id, lines: Object.entries(counts).map(([type, q]) => ({ type, quantity: q })), name: spot.name, email: spot.email,
    phone: spot.phone, waitlist_token: spot.token, pack_id: packId, payment_intent_id: intent,
  });

  async function place(json: string) {
    const placed = await shopApi<{ order: TicketOrder; access_key: string }>(host, "/tickets", { method: "POST", customer, body: json });
    router.push(`${base}/ticket/${placed.order.id}?key=${encodeURIComponent(placed.access_key)}`);
  }

  // Back from a payment method that left the page: finish the booking.
  useEffect(() => {
    const back = resumedPayment();
    if (!back) return;
    shopApi<{ order: TicketOrder; access_key: string }>(host, "/tickets", { method: "POST", customer, body: JSON.stringify({ ...JSON.parse(back.saved), payment_intent_id: back.intentId }) })
      .then((placed) => router.push(`${base}/ticket/${placed.order.id}?key=${encodeURIComponent(placed.access_key)}`), (e: Error) => setError(e.message));
  }, [base, customer, host, router]);

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      const p = await shopApi<PaymentStart>(host, "/tickets/pay", { method: "POST", customer, body: body() });
      if (p.required) setPayment(p);
      else await place(body());
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="mt-6 space-y-4">
      <fieldset disabled={!!payment} className="space-y-2">
        {spot.ticket_types.map((t) => (
          <div key={t.name} className="flex items-center justify-between text-sm">
            <span>{t.name} <span className="text-slate-500">{t.price_cents ? money(t.price_cents) : "Free"}</span></span>
            <span className="flex items-center rounded-lg ring-1 ring-slate-300">
              <button type="button" aria-label={`Fewer ${t.name}`} onClick={() => setCounts({ ...counts, [t.name]: Math.max(0, (counts[t.name] ?? 0) - 1) })} className="size-8">−</button>
              <span className="w-6 text-center font-semibold">{counts[t.name] ?? 0}</span>
              <button type="button" aria-label={`More ${t.name}`} disabled={quantity >= spot.party_size} onClick={() => setCounts({ ...counts, [t.name]: (counts[t.name] ?? 0) + 1 })} className="size-8 disabled:text-slate-300">+</button>
            </span>
          </div>
        ))}
        {quantity > 0 && <PackChoice packs={usable} value={packId} onChange={setPackId} needed={quantity} />}
      </fieldset>
      <ErrorNote>{error}</ErrorNote>
      {payment ? (
        <CardStep start={payment} label="Pay" onAuthorized={(id) => place(body(id))} onBack={() => setPayment(undefined)} resume={body()} />
      ) : (
        <button onClick={start} disabled={busy || quantity === 0} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
          {busy ? "One moment…" : packId ? "Book with my class pack" : `Claim my spot · ${money(total)}${taxPercent ? " incl. tax" : ""}`}
        </button>
      )}
      {packsOn && !customer && (
        <p className="text-xs text-slate-500">
          Have a class pack? <Link href={`${base}/account`} className="font-medium">Sign in</Link> to use it.
        </p>
      )}
    </div>
  );
}
