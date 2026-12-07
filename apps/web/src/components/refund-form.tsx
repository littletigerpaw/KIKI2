"use client";

import { useState, type FormEvent } from "react";
import { Button, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents, toDollars } from "@/lib/money";
import type { Order } from "@/lib/types";

/** Refund all or part of an order: choose the amount, what goes back in stock, and why. */
export function RefundForm({ businessId, order, onDone, onCancel }: { businessId: string; order: Order; onDone: (o: Order) => void; onCancel: () => void }) {
  const left = order.total_cents - (order.refunded_cents ?? 0);
  const [amount, setAmount] = useState(toDollars(left));
  const [restock, setRestock] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const products = order.items.filter((i) => i.product_id);
  const cardPaid = order.total_cents - (order.gift_cents ?? 0);
  const how = order.pay_method === "cash" ? "Give the cash back at the counter." : order.pay_method === "other" ? "Refund it on your other card machine too."
    : `Goes back to ${order.card_label ?? "the card"} first${(order.gift_cents ?? 0) > 0 ? ", then the gift card" : ""}.`;

  // Picking items fills in their price (you can still change the amount).
  function pick(id: string, qty: number) {
    const next = { ...restock, [id]: qty };
    setRestock(next);
    const value = order.items.reduce((sum, i) => sum + (next[i.id] ?? 0) * i.unit_price_cents, 0);
    if (value > 0) setAmount(toDollars(Math.min(value, left)));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(amount);
    if (!cents) return setError("Enter an amount");
    setBusy(true);
    setError(undefined);
    try {
      onDone(await api<Order>(`/businesses/${businessId}/orders/${order.id}/refund`, { method: "POST", body: JSON.stringify({
        amount_cents: cents, reason: reason || null, restock: Object.entries(restock).filter(([, q]) => q > 0).map(([item_id, quantity]) => ({ item_id, quantity })),
      }) }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200">
      <p className="font-semibold text-slate-900">Refund order #{order.number}</p>
      {products.length > 0 && (
        <div>
          <p className="text-xs font-medium text-slate-500">Coming back into stock (optional)</p>
          {products.map((i) => (
            <label key={i.id} className="mt-1 flex items-center justify-between gap-2">
              <span>{i.name}{i.variant_label ? ` (${i.variant_label})` : ""} · {money(i.unit_price_cents)}</span>
              <select value={restock[i.id] ?? 0} onChange={(e) => pick(i.id, Number(e.target.value))} className="rounded-md px-2 py-1 ring-1 ring-slate-300" aria-label={`How many ${i.name}`}>
                {Array.from({ length: i.quantity + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      <label className="block text-xs font-medium text-slate-500">Amount to refund (up to {money(left)})
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`mt-1 ${inputClass}`} />
      </label>
      <input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional, for your records)" aria-label="Reason" className={inputClass} />
      <p className="text-xs text-slate-500">{how} {cardPaid > 0 && order.pay_method !== "cash" && order.pay_method !== "other" ? "Card refunds take 5–10 business days to show." : ""} The customer is emailed.</p>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? "Refunding…" : "Refund"}</Button><Button type="button" variant="secondary" onClick={onCancel}>Back</Button></div>
    </form>
  );
}
