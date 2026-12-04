"use client";

import { useState } from "react";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";

export interface AppliedGift {
  code: string;
  balance_cents: number;
}

/** "Have a gift card?" at checkout: checks the code and shows how much it covers. */
export function GiftCodeField({ host, total, gift, onChange, disabled }: { host: string; total: number; gift?: AppliedGift; onChange: (g?: AppliedGift) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function apply() {
    setBusy(true);
    setError(undefined);
    try {
      const b = await shopApi<{ code: string; balance_cents: number; usable: boolean }>(host, `/gift-cards/balance?code=${encodeURIComponent(code)}`);
      if (!b.usable) setError(b.balance_cents ? "This gift card can't be used. Please contact the store." : "This gift card has no balance left");
      else {
        onChange({ code: b.code, balance_cents: b.balance_cents });
        setOpen(false);
        setCode("");
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (gift) {
    const used = Math.min(gift.balance_cents, total);
    return (
      <div className="flex items-center justify-between rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
        <span>Gift card {gift.code.slice(-4)}: −{money(used)}{gift.balance_cents > used ? ` (${money(gift.balance_cents - used)} stays on it)` : ""}</span>
        {!disabled && <button type="button" onClick={() => onChange(undefined)} className="text-xs text-green-700 underline">Remove</button>}
      </div>
    );
  }
  if (!open) {
    return <button type="button" disabled={disabled} onClick={() => setOpen(true)} className="text-sm font-medium text-[var(--store)]">Have a gift card?</button>;
  }
  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX" aria-label="Gift card code"
          className="min-w-0 flex-1 rounded-md border-0 px-3 py-2 font-mono text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-[var(--store)]" />
        <button type="button" onClick={apply} disabled={busy || code.replace(/[^A-Z0-9]/g, "").length < 16} className="rounded-md bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-40">Apply</button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
