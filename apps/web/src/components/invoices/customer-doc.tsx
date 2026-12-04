"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import type { Doc } from "@/lib/types";
import { DocView } from "./doc-view";

type View = Doc & { business_name: string; can_accept: boolean };

/** The customer's quote or invoice: read it, accept or decline a quote, pay a deposit or invoice, print it. */
export function CustomerDoc({ host, docId, accessKey }: { host: string; docId: string; accessKey: string }) {
  const q = `?key=${encodeURIComponent(accessKey)}`;
  const [doc, setDoc] = useState<View>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [payment, setPayment] = useState<PaymentStart>();
  const load = useCallback(() => shopApi<View>(host, `/documents/${docId}${q}`).then(setDoc, (e: Error) => setError(e.message)), [host, docId, q]);

  useEffect(() => {
    load();
  }, [load]);

  // Back from a payment method that left the page: record that payment.
  useEffect(() => {
    const back = resumedPayment();
    if (back) shopApi<View>(host, `/documents/${docId}/pay${q}`, { method: "POST", body: JSON.stringify({ payment_intent_id: back.intentId }) }).then(setDoc, (e: Error) => setError(e.message));
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function act(path: string, body?: object) {
    setBusy(true);
    setError(undefined);
    try {
      setDoc(await shopApi<View>(host, `/documents/${docId}/${path}${q}`, { method: "POST", body: JSON.stringify(body ?? {}) }));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  async function startPay() {
    setBusy(true);
    setError(undefined);
    try {
      const p = await shopApi<PaymentStart>(host, `/documents/${docId}/pay/start${q}`, { method: "POST" });
      if (p.required) setPayment(p);
      else await act("pay");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  async function paid(intentId: string) {
    setDoc(await shopApi<View>(host, `/documents/${docId}/pay${q}`, { method: "POST", body: JSON.stringify({ payment_intent_id: intentId }) }));
    setPayment(undefined);
  }

  if (!doc) return error ? <div className="mx-auto max-w-xl px-6 py-24"><ErrorNote>{error}</ErrorNote></div> : <Loading />;
  const what = doc.kind === "quote" ? "deposit" : doc.paid_cents ? "balance" : "invoice";
  return (
    <div className="mx-auto max-w-3xl px-6 py-10 print:max-w-none print:p-0">
      <div className="mb-6 space-y-3 print:hidden">
        {doc.can_accept && !declining && (
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); act("accept", { signed_name: name }); }} className="rounded-2xl bg-slate-50 p-5">
            <p className="font-semibold text-slate-900">Ready to go ahead?</p>
            <p className="mt-1 text-sm text-slate-600">
              Type your full name to accept this quote{doc.deposit_percent ? `; then pay the ${money(doc.deposit_cents)} deposit to book it in` : ""}.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" aria-label="Your full name" className={`max-w-xs flex-1 italic ${inputClass}`} />
              <button type="submit" disabled={busy} className="rounded-lg bg-[var(--store)] px-5 py-2 font-semibold text-white disabled:opacity-50">Accept quote</button>
            </div>
            <button type="button" onClick={() => setDeclining(true)} className="mt-3 text-sm text-slate-500 underline">No thanks</button>
          </form>
        )}
        {declining && (
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); act("decline", { reason: reason || null }); setDeclining(false); }} className="rounded-2xl bg-slate-50 p-5">
            <p className="font-semibold text-slate-900">Decline this quote?</p>
            <input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Anything they should know? (optional)" aria-label="Reason" className={`mt-3 ${inputClass}`} />
            <div className="mt-3 flex gap-3"><button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Decline</button><button type="button" onClick={() => setDeclining(false)} className="text-sm text-slate-500">Back</button></div>
          </form>
        )}
        {doc.due_now_cents > 0 && (
          <div className="rounded-2xl bg-slate-50 p-5">
            <p className="font-semibold text-slate-900">{doc.kind === "quote" ? `Accepted. Pay the ${money(doc.due_now_cents)} deposit to confirm.` : `${money(doc.due_now_cents)} due${doc.due_date ? ` by ${new Date(`${doc.due_date}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric" })}` : ""}`}</p>
            <div className="mt-3 max-w-md">
              {payment ? (
                <CardStep start={payment} label={`Pay ${what}`} onAuthorized={paid} onBack={() => setPayment(undefined)} resume="{}" />
              ) : (
                <button onClick={startPay} disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white disabled:opacity-50">{busy ? "One moment…" : `Pay ${money(doc.due_now_cents)} online`}</button>
              )}
            </div>
          </div>
        )}
        {doc.status === "paid" && <p className="rounded-2xl bg-green-50 p-5 font-semibold text-green-800">Paid in full. Thank you!</p>}
        {doc.status === "accepted" && doc.due_now_cents === 0 && <p className="rounded-2xl bg-green-50 p-5 font-semibold text-green-800">Accepted. {doc.business_name} will be in touch. Thank you!</p>}
        {doc.status === "declined" && <p className="rounded-2xl bg-slate-50 p-5 text-slate-600">You declined this quote.</p>}
        {doc.status === "expired" && <p className="rounded-2xl bg-amber-50 p-5 text-amber-800">This quote has expired. Please ask {doc.business_name} for a new one.</p>}
        {doc.status === "void" && <p className="rounded-2xl bg-slate-50 p-5 text-slate-600">This invoice was cancelled. Nothing is owed.</p>}
        <ErrorNote>{error}</ErrorNote>
        <button onClick={() => window.print()} className="text-sm font-medium text-slate-500 hover:text-slate-800">Print or save as PDF</button>
      </div>
      <DocView doc={doc} businessName={doc.business_name} />
    </div>
  );
}
