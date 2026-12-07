"use client";

import { useCallback, useEffect, useState } from "react";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";

interface Page { business_name: string; number: number; lines: { name: string; quantity: number; unit_price_cents: number }[]; total_cents: number; gift_cents: number; due_cents: number; status: string }

/** The page the counter's QR code opens: the customer pays on their own phone. */
export function PhonePay({ host, orderId, accessKey }: { host: string; orderId: string; accessKey: string }) {
  const q = `?key=${encodeURIComponent(accessKey)}`;
  const [page, setPage] = useState<Page>();
  const [payment, setPayment] = useState<PaymentStart>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => shopApi<Page>(host, `/pos-pay/${orderId}${q}`).then(setPage, (e: Error) => setError(e.message)), [host, orderId, q]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const back = resumedPayment();
    if (back) shopApi<Page>(host, `/pos-pay/${orderId}${q}`, { method: "POST", body: JSON.stringify({ payment_intent_id: back.intentId }) }).then(setPage, (e: Error) => setError(e.message));
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function pay(intentId: string | null) {
    setPage(await shopApi<Page>(host, `/pos-pay/${orderId}${q}`, { method: "POST", body: JSON.stringify({ payment_intent_id: intentId }) }));
    setPayment(undefined);
  }

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      const p = await shopApi<PaymentStart>(host, `/pos-pay/${orderId}/start${q}`, { method: "POST" });
      if (p.required) setPayment(p);
      else await pay(null);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (!page) return error ? <div className="mx-auto max-w-md px-6 py-24"><ErrorNote>{error}</ErrorNote></div> : <Loading />;
  return (
    <div className="mx-auto max-w-md px-6 py-10">
      <p className="text-sm text-slate-500">{page.business_name} · Order #{page.number}</p>
      <ul className="mt-4 divide-y divide-slate-100 rounded-xl bg-slate-50 px-4 text-sm">
        {page.lines.map((l, i) => <li key={i} className="flex justify-between py-2"><span>{l.name}{l.quantity > 1 ? ` × ${l.quantity}` : ""}</span><span>{money(l.unit_price_cents * l.quantity)}</span></li>)}
        {page.gift_cents > 0 && <li className="flex justify-between py-2 text-green-700"><span>Gift card</span><span>−{money(page.gift_cents)}</span></li>}
      </ul>
      <p className="mt-4 flex justify-between text-2xl font-bold"><span>Total</span><span>{money(page.due_cents)}</span></p>
      <div className="mt-6">
        {page.status === "paid" ? <p className="rounded-xl bg-green-50 p-5 text-center text-lg font-semibold text-green-800">✅ Paid. Thank you!</p>
          : page.status === "cancelled" ? <p className="rounded-xl bg-slate-50 p-5 text-center text-slate-600">This sale was cancelled.</p>
          : payment ? <CardStep start={payment} label="Pay" onAuthorized={pay} onBack={() => setPayment(undefined)} resume="{}" />
          : <button onClick={start} disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white disabled:opacity-50">{busy ? "One moment…" : `Pay ${money(page.due_cents)}`}</button>}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
