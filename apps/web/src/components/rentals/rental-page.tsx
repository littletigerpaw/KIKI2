"use client";

import { useCallback, useEffect, useState } from "react";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import type { Rental } from "@/lib/types";
import { plural, type RentalKind, words } from "./rate";
import { confirmAction } from "@/lib/dialog";

interface Page { rental: Rental; location: string | null; can_cancel: boolean; cancel_hours: number; waiver_url: string | null; timezone: string; kind?: RentalKind }
const STATUS = { confirmed: "Booked", out: "Picked up", returned: "Returned", cancelled: "Cancelled" };

/** The customer's rental: when and where, sign forms, cancel. */
export function RentalPage({ host, rentalId, accessKey }: { host: string; rentalId: string; accessKey: string }) {
  const q = `?key=${encodeURIComponent(accessKey)}`;
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState<string>();
  const load = useCallback(() => shopApi<Page>(host, `/rental-bookings/${rentalId}${q}`).then(setPage, (e: Error) => setError(e.message)), [host, rentalId, q]);
  useEffect(() => {
    load();
  }, [load]);

  async function cancel() {
    if (!(await confirmAction("Cancel this rental? You'll be refunded."))) return;
    try {
      setPage(await shopApi<Page>(host, `/rental-bookings/${rentalId}/cancel${q}`, { method: "POST" }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!page) return error ? <div className="mx-auto max-w-xl px-6 py-24"><ErrorNote>{error}</ErrorNote></div> : <Loading />;
  const r = page.rental;
  const w = words(page.kind, r.rate_unit);
  const status = { ...STATUS, out: w.out, returned: w.back };
  const at = (iso: string) => new Date(iso).toLocaleString(undefined, { timeZone: page.timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <div className="mx-auto max-w-xl px-6 py-12">
      <p className="text-sm text-slate-500">Rental #{r.number} · {status[r.status]}</p>
      <h1 className="mt-1 text-3xl font-bold text-slate-900">{r.quantity > 1 ? `${r.quantity} × ` : ""}{r.item_name}</h1>
      {page.waiver_url && (
        <a href={page.waiver_url} className="mt-6 block rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
          <span className="font-semibold">Please sign the rental agreement before pickup ✍️</span>
          <span className="block">{r.quantity > 1 ? "Everyone using the gear signs once. Share the link with them." : "It takes about a minute."}</span>
        </a>
      )}
      <dl className="mt-6 space-y-3 rounded-2xl bg-slate-50 p-5 text-sm">
        {r.profile_summary && <div className="flex justify-between gap-4"><dt className="text-slate-500">Staying</dt><dd className="font-semibold text-slate-900">{r.profile_summary}</dd></div>}
        <div className="flex justify-between gap-4"><dt className="text-slate-500">{w.start}</dt><dd className="font-semibold text-slate-900">{at(r.starts_at)}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-slate-500">{w.end}</dt><dd className="font-semibold text-slate-900">{at(r.ends_at)}</dd></div>
        {page.location && <div className="flex justify-between gap-4"><dt className="text-slate-500">Where</dt><dd className="text-right font-semibold text-slate-900">{page.location}</dd></div>}
        <div className="flex justify-between gap-4"><dt className="text-slate-500">Length</dt><dd>{plural(r.rate_unit, r.length)}</dd></div>
        <div className="flex justify-between gap-4 border-t border-slate-200 pt-3"><dt className="text-slate-500">Paid</dt><dd className="font-semibold">{money(r.total_cents)}{r.gift_cents ? ` (${money(r.gift_cents)} by gift card)` : ""}</dd></div>
        {r.deposit_cents > 0 && <p className="text-xs text-slate-500">{money(r.deposit_cents)} damage deposit: your card is on file and only charged if something comes back damaged.</p>}
      </dl>
      <ErrorNote>{error}</ErrorNote>
      {page.can_cancel && <button onClick={cancel} className="mt-6 text-sm text-slate-500 hover:text-red-600">Cancel rental (free up to {page.cancel_hours} hours before)</button>}
    </div>
  );
}
