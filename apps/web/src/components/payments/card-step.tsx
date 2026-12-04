"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useState } from "react";
import { ErrorNote } from "@/components/ui";
import { money } from "@/lib/money";

const KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";
// One Stripe.js per business account (payments go straight to the business).
const loaded = new Map<string, Promise<Stripe | null>>();
function stripeFor(account: string) {
  if (!loaded.has(account)) loaded.set(account, loadStripe(KEY, { stripeAccount: account }));
  return loaded.get(account)!;
}

export interface PaymentStart {
  required: boolean;
  client_secret: string | null;
  payment_intent_id: string | null;
  stripe_account: string | null;
  amount_cents: number;
}

/** Stripe's secure payment form. Card details go straight to Stripe, never to KIKI.
 *  `onAuthorized` runs once the card is approved (held, not yet charged). */
export function CardStep({ start, label, onAuthorized, onBack, resume }: Props) {
  if (!KEY) return <ErrorNote>Card payments aren&apos;t configured on this site yet.</ErrorNote>;
  return (
    <Elements
      stripe={stripeFor(start.stripe_account!)}
      options={{ clientSecret: start.client_secret!, appearance: { theme: "stripe", variables: { colorPrimary: "#0f172a", borderRadius: "8px" } } }}
    >
      <Form start={start} label={label} onAuthorized={onAuthorized} onBack={onBack} resume={resume} />
    </Elements>
  );
}

interface Props {
  start: PaymentStart;
  label: string;
  onAuthorized: (intentId: string) => Promise<void>;
  onBack: () => void;
  /** Saved before paying, in case the payment method sends the customer away (some banks and wallets).
   *  Back on the page, `resumedPayment()` returns it so the booking can finish. */
  resume: string;
}

const SAVED = "kiki-payment:";

/** After a redirect-based payment: the intent id and what was saved before leaving, once. */
export function resumedPayment(): { intentId: string; saved: string } | null {
  const params = new URLSearchParams(window.location.search);
  const intentId = params.get("payment_intent");
  if (!intentId || params.get("redirect_status") !== "succeeded") return null;
  const saved = sessionStorage.getItem(SAVED + intentId);
  sessionStorage.removeItem(SAVED + intentId);
  window.history.replaceState(null, "", window.location.pathname);
  return saved ? { intentId, saved } : null;
}

function Form({ start, label, onAuthorized, onBack, resume }: Props) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function pay() {
    if (!stripe || !elements) return;
    setBusy(true);
    setError(undefined);
    sessionStorage.setItem(SAVED + start.payment_intent_id, resume);
    const { error: failed, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
      confirmParams: { return_url: window.location.href.split("?")[0] },
    });
    if (failed || !paymentIntent) {
      setError(failed?.message ?? "Your payment didn't go through. Please try again.");
      setBusy(false);
      return;
    }
    try {
      await onAuthorized(paymentIntent.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    // Not a <form>: checkout pages are forms already, and forms can't be nested.
    <div className="space-y-4">
      <PaymentElement options={{ layout: "tabs" }} />
      <ErrorNote>{error}</ErrorNote>
      <button type="button" onClick={pay} disabled={!stripe || busy} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
        {busy ? "Processing…" : `${label} · ${money(start.amount_cents)}`}
      </button>
      <button type="button" onClick={onBack} disabled={busy} className="w-full text-sm text-slate-500 hover:text-slate-800">
        ← Change booking
      </button>
      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
        <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 fill-current"><path d="M8 1a3.5 3.5 0 0 0-3.5 3.5V6H4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-.5V4.5A3.5 3.5 0 0 0 8 1Zm2 5H6V4.5a2 2 0 1 1 4 0V6Z" /></svg>
        Secure payment by Stripe
      </p>
    </div>
  );
}
