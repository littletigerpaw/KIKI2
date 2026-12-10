"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import type { TicketOrder } from "@/lib/types";
import { dayIn, timeIn } from "@/lib/when";
import { confirmAction } from "@/lib/dialog";

interface Page {
  order: TicketOrder;
  can_cancel: boolean;
  cancel_hours: number;
  meeting_point: string | null;
  operator_name: string | null;
  online_url: string | null; // online events, once confirmed
  waiver_url: string | null;
  waivers_needed: number;
  waivers_signed: number;
  timezone: string;
}

/** A booking's tickets, with codes to show on arrival, and cancelling. */
export function TicketPage({ host, base, orderId, accessKey }: { host: string; base: string; orderId: string; accessKey: string }) {
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState<string>();
  const path = `/tickets/${orderId}?key=${encodeURIComponent(accessKey)}`;
  const load = useCallback(() => shopApi<Page>(host, path).then(setPage, (e: Error) => setError(e.message)), [host, path]);
  useEffect(() => {
    load();
  }, [load]);

  async function cancel() {
    if (!(await confirmAction("Cancel this booking? Your seats will be released."))) return;
    try {
      setPage(await shopApi<Page>(host, `/tickets/${orderId}/cancel?key=${encodeURIComponent(accessKey)}`, { method: "POST" }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error && !page) return <div className="mx-auto max-w-xl px-6 py-24"><ErrorNote>{error}</ErrorNote></div>;
  if (!page) return <Loading />;
  const { order: o, timezone } = page;
  const cancelled = o.status === "cancelled" || o.status === "declined";
  const headline = { requested: "Request received", confirmed: "You're booked!", declined: "We couldn't confirm this", cancelled: "Booking cancelled" }[o.status];

  return (
    <div className="mx-auto max-w-xl px-6 py-12">
      <p className="text-sm text-slate-500">Booking #{o.number}</p>
      <h1 className={`mt-1 text-3xl font-bold ${cancelled ? "text-slate-500" : "text-slate-900"}`}>{headline}</h1>
      {o.status === "requested" && (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          We&apos;re confirming your spots with {page.operator_name ?? "the operator"}
          {o.confirm_by && <> and will email you by <strong>{dayIn(o.confirm_by, timezone, "short")}, {timeIn(o.confirm_by, timezone)}</strong></>}. You&apos;re only charged if it&apos;s confirmed.
        </p>
      )}
      {o.status === "declined" && (
        <p className="mt-3 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
          {o.decline_reason ?? "Not available on that date"}. You haven&apos;t been charged. <Link href={`${base}/${o.kind === "event" ? "events" : "tours"}`} className="font-semibold text-[var(--store)]">Choose another date</Link>
        </p>
      )}
      {page.waiver_url && page.waivers_signed < page.waivers_needed && o.status !== "cancelled" && o.status !== "declined" && (
        <a href={page.waiver_url} className="mt-4 block rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
          <span className="font-semibold">Please sign before you arrive ✍️ ({page.waivers_signed} of {page.waivers_needed} signed)</span>
          <span className="block">{page.waivers_needed > 1 ? "Everyone in your group signs once. Share this link with them." : "It takes about a minute."}</span>
        </a>
      )}
      <div className="mt-6 rounded-2xl bg-slate-50 p-5">
        <p className="text-lg font-semibold text-slate-900">{o.parent_name}</p>
        {page.operator_name && <p className="text-xs text-slate-500">Operated by {page.operator_name}</p>}
        <p className="text-slate-700">{dayIn(o.starts_at, timezone)} at {timeIn(o.starts_at, timezone)}</p>
        {page.meeting_point && (
          <p className="mt-2 text-sm text-slate-600">
            {o.kind === "event" ? "Venue" : "Meet at"}:{" "}
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(page.meeting_point)}`} target="_blank" rel="noreferrer" className="font-medium text-[var(--store)]">
              {page.meeting_point} ↗
            </a>
          </p>
        )}
        {page.online_url && (
          <a href={page.online_url} target="_blank" rel="noreferrer" className="mt-3 inline-block rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white">
            Join online ↗
          </a>
        )}
        <ul className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-sm">
          {o.lines.map((l) => (
            <li key={l.type} className="flex justify-between"><span>{l.quantity} × {l.type}</span><span>{money(l.quantity * l.unit_price_cents)}</span></li>
          ))}
          <li className="flex justify-between pt-1 font-semibold"><span>Total</span><span>{money(o.total_cents)}</span></li>
        </ul>
      </div>
      {o.supplier_confirmation && <p className="mt-3 text-sm text-slate-600">Operator confirmation: <span className="font-mono font-semibold">{o.supplier_confirmation}</span></p>}
      {o.status === "confirmed" && (
        <section className="mt-8">
          <h2 className="font-semibold text-slate-900">Your tickets</h2>
          <p className="text-sm text-slate-500">Show these codes when you arrive.</p>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {o.tickets.map((t) => (
              <li key={t.id} className="rounded-xl border-2 border-dashed border-slate-300 p-4 text-center">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{t.type_name}</p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-slate-900">{t.code}</p>
                {t.checked_in_at && <p className="mt-1 text-xs font-medium text-green-700">Checked in</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="mt-8 flex flex-wrap justify-between gap-4 text-sm">
        <Link href={`${base}/tours`} className="font-semibold text-[var(--store)]">See more tours</Link>
        {page.can_cancel ? (
          <button onClick={cancel} className="text-slate-500 hover:text-red-600">{o.status === "requested" ? "Withdraw request" : "Cancel booking"}</button>
        ) : (
          !cancelled && <span className="text-slate-400">Cancellation closes {page.cancel_hours} hours before the start</span>
        )}
      </div>
    </div>
  );
}
