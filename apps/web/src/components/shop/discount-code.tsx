"use client";

import { useState } from "react";
import { shopApi } from "@/lib/shop-api";

export interface AppliedCode { code: string; name: string; percent_off: number }

/** "Have a discount code?" for bookings, tickets and rentals: checks it with the store, then
 *  shows what it takes off. The server applies it again when booking (prices never trust the page). */
export function DiscountCode({ host, kind, value, onChange }: {
  host: string; kind: "bookings" | "tickets" | "rentals"; value: AppliedCode | null; onChange: (c: AppliedCode | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function apply() {
    if (!text.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      onChange(await shopApi<AppliedCode>(host, "/discount-codes/check", { method: "POST", body: JSON.stringify({ code: text.trim(), kind }) }));
      setText("");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200">
        <span><span className="font-mono font-semibold">{value.code}</span> · {value.percent_off}% off</span>
        <button type="button" onClick={() => onChange(null)} className="text-xs font-semibold text-emerald-700 hover:underline">Remove</button>
      </div>
    );
  }
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-[var(--store)] hover:underline">Have a discount code?</button>;
  }
  return (
    <div>
      <div className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value.toUpperCase())} placeholder="CODE" aria-label="Discount code" maxLength={40}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }}
          className="min-w-0 flex-1 rounded-lg border-0 px-3 py-2 font-mono text-sm uppercase ring-1 ring-slate-300 focus:ring-2 focus:ring-[var(--store)] focus:outline-none" />
        <button type="button" onClick={apply} disabled={busy || !text.trim()}
          className="shrink-0 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50">
          {busy ? "…" : "Apply"}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
    </div>
  );
}

/** What a code takes off (rounded like the server: to the nearest cent). */
export const codeOff = (cents: number, c: AppliedCode | null) => (c ? cents - Math.floor((cents * (100 - c.percent_off) + 50) / 100) : 0);
