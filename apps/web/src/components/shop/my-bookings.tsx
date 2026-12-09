"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MoveBooking } from "@/components/bookings/move-booking";
import { Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import type { Booking } from "@/lib/types";
import { dayIn, timeIn } from "@/lib/when";

const STATUS: Record<Booking["status"], [string, string]> = {
  confirmed: ["Confirmed", "bg-green-50 text-green-700"],
  completed: ["Completed", "bg-slate-100 text-slate-600"],
  no_show: ["Missed", "bg-slate-100 text-slate-600"],
  cancelled: ["Cancelled", "bg-slate-100 text-slate-500"],
};

/** A customer's bookings at this store, with cancel for upcoming ones. */
export function MyBookings({ host, base, email, timeZone }: { host: string; base: string; email: string; timeZone: string }) {
  const [bookings, setBookings] = useState<Booking[]>();
  const [error, setError] = useState<string>();
  const [now] = useState(() => Date.now());
  const [moving, setMoving] = useState<string>();
  const movingService = bookings?.find((b) => b.id === moving)?.service_id;
  const times = useCallback(
    (day: string) => shopApi<{ slots: { start: string }[] }>(host, `/services/${movingService}/availability?date=${day}`).then((r) => r.slots.map((s) => s.start)),
    [host, movingService],
  );

  useEffect(() => {
    shopApi<Booking[]>(host, "/bookings", { customer: email }).then(setBookings, () => setBookings([]));
  }, [host, email]);

  async function cancel(b: Booking) {
    if (!window.confirm(`Cancel ${b.service_name} on ${dayIn(b.starts_at, timeZone)}?`)) return;
    try {
      const updated = await shopApi<Booking>(host, `/bookings/${b.id}/cancel`, { method: "POST", customer: email });
      setBookings((all) => all?.map((x) => (x.id === b.id ? updated : x)));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const upcoming = (bookings ?? []).filter((b) => b.status === "confirmed" && new Date(b.starts_at).getTime() > now).reverse();
  const past = (bookings ?? []).filter((b) => !upcoming.includes(b));

  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold text-slate-900">Your bookings</h2>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {!bookings ? (
        <Loading />
      ) : bookings.length === 0 ? (
        <p className="mt-3 rounded-xl bg-slate-50 px-5 py-6 text-center text-sm text-slate-500">
          No bookings yet.{" "}
          <Link href={`${base}/book`} className="font-semibold text-[var(--store)]">
            Book now
          </Link>
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {[...upcoming, ...past].map((b) => {
            const [label, look] = STATUS[b.status];
            const isUpcoming = upcoming.includes(b);
            return (
              <li key={b.id} className={`flex flex-wrap items-center gap-4 rounded-xl p-4 ring-1 ring-slate-200 ${isUpcoming ? "" : "opacity-70"}`}>
                <div className="w-16 shrink-0 rounded-lg bg-slate-50 py-2 text-center">
                  <p className="text-xs text-slate-500">{new Date(b.starts_at).toLocaleDateString(undefined, { timeZone, month: "short" })}</p>
                  <p className="text-xl font-bold text-slate-900">{new Date(b.starts_at).toLocaleDateString(undefined, { timeZone, day: "numeric" })}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">
                    {b.service_name === "Table reservation" ? `Table for ${b.party_size}` : b.service_name}
                  </p>
                  <p className="text-sm text-slate-500">
                    {dayIn(b.starts_at, timeZone, "short")} · {timeIn(b.starts_at, timeZone)}
                    {b.staff_name && ` · with ${b.staff_name}`}
                    {b.party_size > 1 && ` · ${b.party_size} people`}
                    {b.price_cents > 0 && ` · ${money(b.price_cents)}`}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>{label}</span>
                {isUpcoming && moving !== b.id && (
                  <div className="flex gap-3">
                    {b.service_id && b.service_name !== "Table reservation" && (
                      <button onClick={() => setMoving(b.id)} className="text-sm font-medium text-[var(--store)] hover:underline">Change time</button>
                    )}
                    <button onClick={() => cancel(b)} className="text-sm font-medium text-slate-500 hover:text-red-600">
                      Cancel
                    </button>
                  </div>
                )}
                {moving === b.id && (
                  <MoveBooking booking={b} timeZone={timeZone} times={times}
                    move={(start) => shopApi<Booking>(host, `/bookings/${b.id}/move`, { method: "POST", customer: email, body: JSON.stringify({ start }) })}
                    onDone={(updated) => { setBookings((all) => all?.map((x) => (x.id === updated.id ? updated : x))); setMoving(undefined); }}
                    onCancel={() => setMoving(undefined)} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
