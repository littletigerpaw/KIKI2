"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { LiveCalendar } from "@/components/tours/live-calendar";
import { ErrorNote, inputClass } from "@/components/ui";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Customer, TicketOrder, TourDetail } from "@/lib/types";

const REFRESH_SECONDS = 30;

/** Pick a departure and how many of each ticket, enter details, pay (test mode). */
export function TicketPicker({ tour: initial, host, base, timeZone }: { tour: TourDetail; host: string; base: string; timeZone: string }) {
  const router = useRouter();
  const customer = useCustomerEmail(host);
  const [tour, setTour] = useState(initial);
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [departureId, setDepartureId] = useState(initial.departures.find((d) => d.left > 0)?.id);

  // Keep seats current while the page is open (live tours ask the operator each time).
  useEffect(() => {
    const refresh = setInterval(() => {
      shopApi<TourDetail>(host, `/tours/${initial.id}`).then((fresh) => {
        setTour(fresh);
        setUpdatedAt(Date.now());
      }, () => {});
    }, REFRESH_SECONDS * 1000);
    const tick = setInterval(() => setNow(Date.now()), 5000);
    return () => {
      clearInterval(refresh);
      clearInterval(tick);
    };
  }, [host, initial.id]);
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries(tour.ticket_types.map((t, i) => [t.name, i === 0 ? 1 : 0])));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then((c) => {
      setName((n) => n || c.display_name);
      setEmail((e) => e || c.email);
    }, () => {});
  }, [customer, host]);

  const departure = tour.departures.find((d) => d.id === departureId);
  // If seats dropped while choosing (the calendar refreshes), never ask for more than are left.
  const chosen: Record<string, number> = Object.fromEntries(
    tour.ticket_types.map((t) => [t.name, Math.min(counts[t.name] ?? 0, departure ? (departure.left_by_type[t.name] ?? departure.left) : 0)]),
  );
  const quantity = Object.values(chosen).reduce((a, b) => a + b, 0);
  const total = tour.ticket_types.reduce((sum, t) => sum + (chosen[t.name] ?? 0) * t.price_cents, 0);
  const secondsAgo = Math.max(0, Math.round((now - updatedAt) / 1000));

  if (!tour.departures.some((d) => d.left > 0)) {
    return (
      <p className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
        {tour.live_status === "down"
          ? `We can't reach ${tour.operator_name ?? "the operator"}'s booking system right now. Please try again in a few minutes.`
          : tour.departures.length ? "Every date is sold out right now. Check back soon." : "No dates are open right now. Check back soon."}
      </p>
    );
  }

  async function book(e: FormEvent) {
    e.preventDefault();
    if (!departure) return;
    setBusy(true);
    setError(undefined);
    try {
      const placed = await shopApi<{ order: TicketOrder; access_key: string }>(host, "/tickets", {
        method: "POST",
        customer,
        body: JSON.stringify({
          session_id: departure.id,
          tour_id: tour.live_status ? tour.id : null,
          lines: Object.entries(chosen).map(([type, q]) => ({ type, quantity: q })),
          name,
          email,
          phone: phone.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      router.push(`${base}/ticket/${placed.order.id}?key=${encodeURIComponent(placed.access_key)}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      // Refresh seats right away so the calendar shows what's really left.
      shopApi<TourDetail>(host, `/tours/${initial.id}`).then((fresh) => {
        setTour(fresh);
        setUpdatedAt(Date.now());
      }, () => {});
    }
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
      />
      {departure && departure.left === 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">That time just sold out. Please choose another.</p>
      )}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-900">Tickets</p>
        {tour.ticket_types.map((t) => (
          <div key={t.name} className="flex items-center justify-between gap-3 text-sm">
            <span>
              {t.name} <span className="text-slate-500">{t.price_cents ? money(t.price_cents) : "Free"}</span>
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
          <input maxLength={1000} placeholder="Allergies, accessibility, questions (optional)" aria-label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={busy || quantity === 0 || !departure || departure.left === 0} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
        {busy ? "Sending…" : quantity ? `${tour.booking_mode === "request" ? "Request to book" : "Book"} ${quantity} · ${money(total)}` : "Choose tickets"}
      </button>
      {tour.booking_mode === "request" && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-center text-xs text-slate-600">
          We confirm your spots with {tour.operator_name ?? "the operator"} within {tour.confirm_hours} hours. You&apos;re only charged if it&apos;s confirmed.
        </p>
      )}
      <p className="text-center text-xs text-slate-400">
        Free cancellation up to {tour.cancel_hours} hours before · Test mode: nothing is charged
      </p>
    </form>
  );
}
