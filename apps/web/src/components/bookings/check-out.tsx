"use client";

import { useState } from "react";
import { ErrorNote } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents, toDollars } from "@/lib/money";
import type { Booking } from "@/lib/types";

/** Check out a booking at the visit: what's left to pay, a tip, how they paid, a receipt. */
export function CheckOut({ businessId, booking, onDone, onCancel, register = false }: { businessId: string; booking: Booking; onDone: (b: Booking) => void; onCancel: () => void; register?: boolean }) {
  const onlineKept = booking.paid_cents - booking.refunded_cents;
  const due = booking.pack_credits ? 0 : Math.max(booking.price_cents - onlineKept, 0);
  const [amount, setAmount] = useState(toDollars(due));
  const [tip, setTip] = useState("");
  const [method, setMethod] = useState<"cash" | "card" | "other">("card");
  const [ref, setRef] = useState("");
  const [receipt, setReceipt] = useState(!!booking.email);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const amountCents = toCents(amount || "0");
  const tipCents = toCents(tip || "0");
  const base = booking.price_cents || due;

  async function save() {
    if (amountCents === null || tipCents === null) return setError("Enter amounts like 45 or 39.99");
    setBusy(true);
    setError(undefined);
    try {
      onDone(await api<Booking>(`/businesses/${businessId}/bookings/${booking.id}/checkout`, {
        method: "POST", body: JSON.stringify({ amount_cents: amountCents, tip_cents: tipCents, method, ref: ref || null, receipt }),
      }));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 w-full space-y-3 rounded-xl bg-slate-50 p-4 text-sm ring-1 ring-slate-200">
      <p className="font-semibold text-slate-900">
        Check out {booking.name.split(" ")[0]}
        <span className="ml-2 font-normal text-slate-500">
          {booking.pack_credits ? "Paid with a class pack" : onlineKept > 0 ? `${money(onlineKept)} paid online · ${money(due)} left` : `${money(due)} due`}
        </span>
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="block">Taking now
          <span className="relative mt-1 block w-32">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">$</span>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-lg border-0 py-1.5 pr-2 pl-6 ring-1 ring-slate-300" />
          </span>
        </label>
        <div>
          <p>Tip</p>
          <div className="mt-1 flex items-center gap-1.5">
            {[15, 18, 20].map((p) => (
              <button key={p} type="button" onClick={() => setTip(toDollars(Math.round((base * p) / 100)))}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ${tipCents === Math.round((base * p) / 100) && tipCents ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-300"}`}>
                {p}%
              </button>
            ))}
            <span className="relative block w-24">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">$</span>
              <input inputMode="decimal" value={tip} onChange={(e) => setTip(e.target.value)} placeholder="0" aria-label="Tip" className="w-full rounded-lg border-0 py-1.5 pr-2 pl-6 ring-1 ring-slate-300" />
            </span>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {([["card", "Card machine"], ["cash", "Cash"], ["other", "Other"]] as const).map(([v, l]) => (
          <label key={v} className="flex items-center gap-2"><input type="radio" checked={method === v} onChange={() => setMethod(v)} /> {l}</label>
        ))}
        {method === "card" && <input maxLength={60} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Receipt # (optional)" className="w-40 rounded-lg border-0 px-2 py-1 ring-1 ring-slate-300" />}
      </div>
      {booking.email && <label className="flex items-center gap-2"><input type="checkbox" checked={receipt} onChange={(e) => setReceipt(e.target.checked)} /> Email a receipt to {booking.email}</label>}
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
          {busy ? "Saving…" : `Paid ${money((amountCents ?? 0) + (tipCents ?? 0))}`}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-white">Cancel</button>
        {register && (
          <a href={`/register/${businessId}?booking=${booking.id}`} className="ml-auto self-center text-sm font-semibold text-indigo-600 hover:underline">
            Check out at the Register (with products, card reader) →
          </a>
        )}
      </div>
    </div>
  );
}
