"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ErrorNote, inputClass } from "@/components/ui";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Customer, Departure, TicketOrder, TourDetail } from "@/lib/types";
import { dayIn, timeIn } from "@/lib/when";

/** Pick a departure and how many of each ticket, enter details, pay (test mode). */
export function TicketPicker({ tour, host, base, timeZone }: { tour: TourDetail; host: string; base: string; timeZone: string }) {
  const router = useRouter();
  const customer = useCustomerEmail(host);
  const [departureId, setDepartureId] = useState(tour.departures[0]?.id);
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
  const quantity = Object.values(counts).reduce((a, b) => a + b, 0);
  const total = tour.ticket_types.reduce((sum, t) => sum + (counts[t.name] ?? 0) * t.price_cents, 0);
  const byDay = useMemo(() => {
    const groups = new Map<string, Departure[]>();
    for (const d of tour.departures) {
      const key = dayIn(d.starts_at, timeZone, "short");
      groups.set(key, [...(groups.get(key) ?? []), d]);
    }
    return [...groups.entries()].slice(0, 30);
  }, [tour.departures, timeZone]);

  if (tour.departures.length === 0) {
    return (
      <p className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">
        {tour.live_status === "down"
          ? `We can't reach ${tour.operator_name ?? "the operator"}'s booking system right now. Please try again in a few minutes.`
          : "No dates are open right now. Check back soon."}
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
          lines: Object.entries(counts).map(([type, q]) => ({ type, quantity: q })),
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
    }
  }

  const left = (type: string) => departure?.left_by_type[type] ?? 0;
  return (
    <form onSubmit={book} className="space-y-5 rounded-2xl p-5 ring-1 ring-slate-200">
      {tour.live_status === "ok" && (
        <p className="flex items-center gap-2 text-xs font-medium text-green-700">
          <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-green-400 opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-green-600" /></span>
          Live availability{tour.operator_name ? ` from ${tour.operator_name}` : ""}
        </p>
      )}
      {tour.live_status === "down" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Live availability is briefly unavailable. You can still request a spot and we&apos;ll confirm it.</p>
      )}
      <div>
        <p className="text-sm font-semibold text-slate-900">Choose a date</p>
        <div className="mt-2 max-h-64 space-y-3 overflow-y-auto pr-1">
          {byDay.map(([day, list]) => (
            <div key={day}>
              <p className="text-xs font-medium text-slate-500">{day}</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {list.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={d.id === departureId}
                    onClick={() => setDepartureId(d.id)}
                    className={`rounded-lg px-3 py-1.5 text-sm ring-1 ${d.id === departureId ? "bg-slate-900 text-white ring-slate-900" : "ring-slate-300 hover:ring-slate-500"}`}
                  >
                    {timeIn(d.starts_at, timeZone)}
                    <span className="ml-1 text-xs opacity-70">{d.left <= 5 ? `${d.left} left` : ""}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-900">Tickets</p>
        {tour.ticket_types.map((t) => (
          <div key={t.name} className="flex items-center justify-between gap-3 text-sm">
            <span>
              {t.name} <span className="text-slate-500">{t.price_cents ? money(t.price_cents) : "Free"}</span>
            </span>
            <span className="flex items-center rounded-lg ring-1 ring-slate-300">
              <button type="button" aria-label={`Fewer ${t.name}`} onClick={() => setCounts({ ...counts, [t.name]: Math.max(0, (counts[t.name] ?? 0) - 1) })} className="size-8">−</button>
              <span className="w-6 text-center font-semibold">{counts[t.name] ?? 0}</span>
              <button
                type="button"
                aria-label={`More ${t.name}`}
                disabled={(counts[t.name] ?? 0) >= left(t.name) || quantity >= tour.max_per_order}
                onClick={() => setCounts({ ...counts, [t.name]: (counts[t.name] ?? 0) + 1 })}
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
      <button type="submit" disabled={busy || quantity === 0 || !departure} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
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
