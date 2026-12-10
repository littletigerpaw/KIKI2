"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { Order } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { RefundForm } from "@/components/refund-form";
import { confirmAction } from "@/lib/dialog";

interface Summary {
  day: string; sales: Order[]; count: number; gross_cents: number; tips_cents: number; refunded_cents: number;
  by_method: { method: string; count: number; total_cents: number }[]; cash_in_drawer_cents: number;
}

export const METHOD: Record<string, [string, string]> = {
  cash: ["💵", "Cash"], reader: ["💳", "Card reader"], phone: ["📱", "Customer's phone"], other: ["🧾", "Other card machine"], gift: ["🎁", "Gift card"],
};

const today = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
const shift = (day: string, n: number) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/** A day at the counter: what was sold, how people paid, what should be in the cash drawer. */
export function InPersonSales({ businessId, timeZone, manager }: { businessId: string; timeZone: string; manager: boolean }) {
  const [day, setDay] = useState(() => today(timeZone));
  const { data, error, reload } = useApi<Summary>(`/businesses/${businessId}/pos/summary?day=${day}`);
  const [open, setOpen] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [refunding, setRefunding] = useState<string>();

  async function refund(o: Order) {
    const how = o.pay_method === "cash" ? "Give the customer their cash back." : o.pay_method === "other" ? "Refund it on the other card machine too." : "The card is refunded automatically.";
    if (!(await confirmAction(`Refund order #${o.number} (${money(o.total_cents)})? ${how} Items go back into stock.`))) return;
    setActionError(undefined);
    try {
      await api(`/businesses/${businessId}/pos/sales/${o.id}/refund`, { method: "POST" });
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  const isToday = day === today(timeZone);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">In-person sales</h2>
          <p className="text-sm text-slate-500">Sales at the counter with KIKI Register. Online orders are under Online orders.</p>
        </div>
        <Link href={`/register/${businessId}`} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500">Open Register</Link>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" onClick={() => setDay(shift(day, -1))} aria-label="Previous day">‹</Button>
        <input type="date" value={day} max={today(timeZone)} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" className="rounded-lg px-3 py-2 text-sm ring-1 ring-slate-300" />
        <Button variant="secondary" onClick={() => setDay(shift(day, 1))} disabled={isToday} aria-label="Next day">›</Button>
        {!isToday && <button onClick={() => setDay(today(timeZone))} className="text-sm text-indigo-600">Today</button>}
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : !data ? <Loading /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            <Stat label="Sales" value={money(data.gross_cents)} hint={`${data.count} ${data.count === 1 ? "sale" : "sales"}`} />
            <Stat label="Tips" value={money(data.tips_cents)} />
            <Stat label="Cash in the drawer" value={money(data.cash_in_drawer_cents)} hint="Cash taken, minus cash refunds (plus your starting float)" />
            <Stat label="Refunded" value={money(data.refunded_cents)} />
          </div>
          {data.by_method.length > 0 && (
            <Card title="How customers paid">
              <ul className="grid gap-3 sm:grid-cols-3">
                {data.by_method.map((m) => (
                  <li key={m.method} className="flex items-center gap-3 rounded-lg bg-slate-50 px-4 py-3">
                    <span className="text-2xl">{METHOD[m.method]?.[0] ?? "•"}</span>
                    <span><span className="block text-sm text-slate-500">{METHOD[m.method]?.[1] ?? m.method} · {m.count}</span><span className="block font-semibold">{money(m.total_cents)}</span></span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-slate-500">Card reader and phone payments go to your Stripe account. Other card machines pay you through their own provider.</p>
            </Card>
          )}
          <Card title={`Sales on ${new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}`}>
            <ErrorNote>{actionError}</ErrorNote>
            {data.sales.length === 0 ? <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No in-person sales this day.</p> : (
              <ul className="divide-y divide-slate-100">
                {data.sales.map((o) => (
                  <li key={o.id} className="py-3 text-sm">
                    <button onClick={() => setOpen(open === o.id ? undefined : o.id)} className="flex w-full flex-wrap items-center gap-3 text-left">
                      <span className="w-16 text-slate-500">{new Date(o.created_at).toLocaleTimeString(undefined, { timeZone, hour: "numeric", minute: "2-digit" })}</span>
                      <span className="min-w-0 flex-1"><span className="font-medium text-slate-900">#{o.number}</span> <span className="text-slate-500">· {o.items.filter((i) => i.name !== "Tip").map((i) => i.name).join(", ")}</span></span>
                      <span title={METHOD[o.pay_method ?? ""]?.[1]}>{METHOD[o.pay_method ?? ""]?.[0]}</span>
                      <span className={`w-20 text-right font-semibold ${o.status === "cancelled" ? "text-slate-400 line-through" : ""}`}>{money(o.total_cents)}</span>
                    </button>
                    {open === o.id && (
                      <div className="mt-2 ml-16 space-y-1 rounded-lg bg-slate-50 p-3">
                        {o.items.map((i, n) => <p key={n} className="flex justify-between"><span>{i.name}{i.quantity > 1 ? ` × ${i.quantity}` : ""}</span><span>{money(i.unit_price_cents * i.quantity)}</span></p>)}
                        {(o.gift_cents ?? 0) > 0 && <p className="flex justify-between text-green-700"><span>Gift card</span><span>−{money(o.gift_cents ?? 0)}</span></p>}
                        <p className="text-xs text-slate-500">{o.card_label ?? METHOD[o.pay_method ?? ""]?.[1]} · rung up by {o.sold_by ?? "—"}{o.email ? ` · receipt to ${o.email}` : ""}{o.signed ? " · signed ✍️" : ""}</p>
                        {(o.refunded_cents ?? 0) > 0 && <p className="text-xs font-medium text-slate-500">Refunded {money(o.refunded_cents ?? 0)}</p>}
                        {manager && o.status !== "cancelled" && (refunding === o.id
                          ? <RefundForm businessId={businessId} order={o} onCancel={() => setRefunding(undefined)} onDone={() => { setRefunding(undefined); reload(); }} />
                          : <span className="flex gap-4"><button onClick={() => setRefunding(o.id)} className="text-xs font-medium text-slate-600">Refund part…</button>
                              <button onClick={() => refund(o)} className="text-xs font-medium text-red-600">Refund whole sale</button></span>)}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </div>
  );
}
