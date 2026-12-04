"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import { ErrorNote, inputClass } from "@/components/ui";
import { money, toCents } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Customer } from "@/lib/types";

interface Bought { code: string; amount_cents: number; sent_to: string }

/** Buy a gift card for someone (or yourself): choose an amount, add a message, pay. */
export function BuyGiftCard({ host, storeName, presets, min, max }: { host: string; storeName: string; presets: number[]; min: number; max: number }) {
  const customer = useCustomerEmail(host);
  const [amount, setAmount] = useState(presets[1] ?? presets[0]);
  const [custom, setCustom] = useState("");
  const [forSomeone, setForSomeone] = useState(true);
  const [v, setV] = useState({ purchaser_name: "", purchaser_email: "", recipient_name: "", recipient_email: "", message: "" });
  const [payment, setPayment] = useState<PaymentStart>();
  const [bought, setBought] = useState<Bought>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const cents = custom ? toCents(custom) ?? 0 : amount;

  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then((c) => setV((x) => ({ ...x, purchaser_name: x.purchaser_name || c.display_name, purchaser_email: x.purchaser_email || c.email })), () => {});
  }, [customer, host]);

  // Back from a payment method that left the page: finish the purchase.
  useEffect(() => {
    const back = resumedPayment();
    if (back) place(JSON.stringify({ ...JSON.parse(back.saved), payment_intent_id: back.intentId })).catch((e: Error) => setError(e.message));
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function details(paymentIntentId: string | null = null) {
    return JSON.stringify({
      amount_cents: cents, purchaser_name: v.purchaser_name, purchaser_email: v.purchaser_email,
      recipient_name: forSomeone ? v.recipient_name || null : null, recipient_email: forSomeone ? v.recipient_email || null : null,
      message: forSomeone ? v.message || null : null, payment_intent_id: paymentIntentId,
    });
  }

  async function place(body: string) {
    setBought(await shopApi<Bought>(host, "/gift-cards", { method: "POST", customer, body }));
  }

  async function start(e: FormEvent) {
    e.preventDefault();
    if (cents < min || cents > max) return setError(`Choose an amount from ${money(min)} to ${money(max)}`);
    setBusy(true);
    setError(undefined);
    try {
      const p = await shopApi<PaymentStart>(host, "/gift-cards/pay", { method: "POST", customer, body: details() });
      if (p.required) setPayment(p);
      else await place(details());
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  if (bought) {
    return (
      <div className="mx-auto max-w-md text-center">
        <div className="rounded-2xl bg-[var(--store)] p-6 text-left text-white shadow-lg">
          <p className="text-sm opacity-80">{storeName}</p>
          <p className="mt-8 text-3xl font-bold">{money(bought.amount_cents)}</p>
          <p className="mt-4 font-mono text-lg tracking-widest">{bought.code}</p>
        </div>
        <p className="mt-6 font-semibold text-slate-900">Done! The gift card was emailed to {bought.sent_to}.</p>
        <p className="mt-1 text-sm text-slate-500">It never expires and works on everything here, online or in person.</p>
      </div>
    );
  }

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <form onSubmit={start} className="mx-auto max-w-lg space-y-6">
      <fieldset disabled={!!payment} className="space-y-6">
        <div>
          <p className="text-sm font-semibold text-slate-900">Amount</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {presets.map((p) => (
              <button key={p} type="button" onClick={() => { setAmount(p); setCustom(""); }}
                className={`rounded-lg px-4 py-2 font-semibold ring-1 ${!custom && amount === p ? "bg-[var(--store)] text-white ring-[var(--store)]" : "ring-slate-300 hover:ring-slate-500"}`}>
                {money(p)}
              </button>
            ))}
            <input inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Other $" aria-label="Other amount"
              className={`w-28 rounded-lg px-3 py-2 ring-1 ${custom ? "ring-2 ring-[var(--store)]" : "ring-slate-300"}`} />
          </div>
        </div>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" checked={forSomeone} onChange={() => setForSomeone(true)} /> Send it to someone</label>
          <label className="flex items-center gap-2"><input type="radio" checked={!forSomeone} onChange={() => setForSomeone(false)} /> It&apos;s for me</label>
        </div>
        {forSomeone && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <input required maxLength={120} placeholder="Their name" aria-label="Their name" value={v.recipient_name} onChange={set("recipient_name")} className={inputClass} />
              <input required type="email" placeholder="Their email" aria-label="Their email" value={v.recipient_email} onChange={set("recipient_email")} className={inputClass} />
            </div>
            <textarea rows={3} maxLength={500} placeholder="Add a message (optional)" aria-label="Message" value={v.message} onChange={set("message")} className={inputClass} />
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <input required maxLength={120} autoComplete="name" placeholder="Your name" aria-label="Your name" value={v.purchaser_name} onChange={set("purchaser_name")} className={inputClass} />
          <input required type="email" autoComplete="email" placeholder="Your email" aria-label="Your email" value={v.purchaser_email} onChange={set("purchaser_email")} className={inputClass} />
        </div>
      </fieldset>
      <ErrorNote>{error}</ErrorNote>
      {payment ? (
        <CardStep start={payment} label="Pay" onAuthorized={(id) => place(details(id))} onBack={() => setPayment(undefined)} resume={details()} />
      ) : (
        <button type="submit" disabled={busy || !cents} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
          {busy ? "One moment…" : `Continue · ${money(cents)} gift card`}
        </button>
      )}
      <p className="text-center text-xs text-slate-500">Gift cards never expire and work on everything at {storeName}.</p>
    </form>
  );
}

/** Look up what's left on a card. */
export function CheckBalance({ host, initialCode }: { host: string; initialCode?: string }) {
  const [code, setCode] = useState(initialCode ?? "");
  const [result, setResult] = useState<string>();

  const lookup = (c: string) =>
    shopApi<{ balance_cents: number; initial_cents: number; usable: boolean }>(host, `/gift-cards/balance?code=${encodeURIComponent(c)}`).then(
      (b) => setResult(b.usable || b.balance_cents === 0 ? `Balance: ${money(b.balance_cents)} of ${money(b.initial_cents)}` : "This gift card can't be used. Please contact the store."),
      (err: Error) => setResult(err.message),
    );

  function check(e: FormEvent) {
    e.preventDefault();
    lookup(code);
  }

  useEffect(() => {
    if (initialCode) lookup(initialCode);
    // Only for a code in the link (from the gift card email).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <form onSubmit={check} className="mx-auto max-w-lg">
      <p className="text-sm font-semibold text-slate-900">Check a balance</p>
      <div className="mt-2 flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX" aria-label="Gift card code" className={`font-mono ${inputClass}`} />
        <button type="submit" disabled={code.replace(/[^A-Z0-9]/g, "").length < 16} className="rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-40">Check</button>
      </div>
      {result && <p className="mt-2 text-sm font-medium text-slate-700">{result}</p>}
    </form>
  );
}
