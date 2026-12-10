"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { GiftCodeField, type AppliedGift } from "@/components/gift-cards/gift-code-field";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import { ProductImage } from "@/components/shop/price";
import { Summary } from "@/components/shop/summary";
import { useQuote } from "@/components/shop/use-quote";
import type { StoreContext } from "@/components/store-shell";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { clearCart, useCart } from "@/lib/cart";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import { getAttribution, track } from "@/lib/tracking";
import type { Customer, Order } from "@/lib/types";

const EMPTY_ADDRESS = { line1: "", line2: "", city: "", region: "", postal_code: "", country: "US" };

export function CheckoutView({ business, host, base }: StoreContext) {
  const cart = useCart(host);
  const customer = useCustomerEmail(host);
  const [delivery, setDelivery] = useState<"ship" | "pickup">("ship");
  const { quote, error: quoteError, empty } = useQuote(host, cart, delivery);
  const offered = quote?.delivery_options ?? [{ kind: "ship" as const, label: "Shipping", cents: 0 }];
  // A store that only does pickup: switch to it once we know.
  if (quote && !offered.some((o) => o.kind === delivery) && offered[0]) setDelivery(offered[0].kind);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [error, setError] = useState<string>();
  const [paying, setPaying] = useState(false);
  const [order, setOrder] = useState<Order>();
  const [payment, setPayment] = useState<PaymentStart>();
  const [gift, setGift] = useState<AppliedGift>();

  // Tell the ad platforms a checkout started (once the cart is priced).
  const started = quote?.total_cents;
  useEffect(() => {
    if (started !== undefined && quote) {
      track("InitiateCheckout", { value_cents: started, ids: quote.lines.map((l) => l.product_id), quantity: quote.lines.reduce((n, l) => n + l.quantity, 0) });
    }
    // Only when the total first becomes known or changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  // Signed-in customers: fill in their details.
  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then(
      (c) => {
        setEmail((e) => e || c.email);
        setName((n) => n || c.display_name);
      },
      () => {},
    );
  }, [customer, host]);

  // Back from a payment method that left the page (some banks and wallets): finish that order.
  useEffect(() => {
    const back = resumedPayment();
    if (back) place(JSON.stringify({ ...JSON.parse(back.saved), payment_intent_id: back.intentId })).catch((err: Error) => setError(err.message));
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (order) return <Confirmation order={order} base={base} storeName={business.name} signedIn={!!customer} />;
  if (cart === undefined) return <Loading />;
  if (empty) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Your cart is empty.</p>
        <Link href={`${base}/products`} className="mt-4 inline-block font-semibold text-[var(--store)]">
          Start shopping →
        </Link>
      </div>
    );
  }

  // Once we have their email, the store keeps the cart (for one reminder if they leave).
  function saveCart() {
    if (!cart || cart.items.length === 0 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
    shopApi(host, "/checkout/started", { method: "POST", body: JSON.stringify({ items: cart.items, code: cart.code, delivery, email, name: name || null }) }).catch(() => {});
  }

  function details(paymentIntentId: string | null = null) {
    return JSON.stringify({
      items: quote!.lines.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, quantity: l.quantity })),
      code: quote!.discount_code,
      email,
      name,
      delivery,
      shipping_address: delivery === "ship" ? { ...address, line2: address.line2 || null, region: address.region || null } : null,
      attribution: getAttribution(host),
      payment_intent_id: paymentIntentId,
      gift_code: gift?.code ?? null,
    });
  }

  // Places the order (with a card, only once it's approved). Errors go to the caller.
  async function place(body: string) {
    const placed = await shopApi<Order>(host, "/checkout", { method: "POST", customer, body });
    track("Purchase", {
      value_cents: placed.total_cents,
      ids: placed.items.map((i) => i.product_id).filter((id): id is string => !!id),
      quantity: placed.items.reduce((n, i) => n + i.quantity, 0),
    });
    clearCart(host);
    setOrder(placed);
  }

  // Step 1: price it on the server and start the payment (card stores); test mode places it straight away.
  async function pay(e: FormEvent) {
    e.preventDefault();
    if (!cart || !quote) return;
    setPaying(true);
    setError(undefined);
    try {
      const start = await shopApi<PaymentStart>(host, "/checkout/pay", { method: "POST", customer, body: details() });
      if (start.required) {
        setPayment(start);
        setPaying(false);
      } else {
        await place(details());
      }
    } catch (err) {
      setError((err as Error).message);
      setPaying(false);
    }
  }

  const field = (key: keyof typeof address, label: string, opts: { required?: boolean; auto?: string; span?: boolean } = {}) => (
    <label className={`block ${opts.span ? "sm:col-span-2" : ""}`}>
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <input
        required={opts.required ?? true}
        autoComplete={opts.auto}
        value={address[key] ?? ""}
        onChange={(e) => setAddress({ ...address, [key]: e.target.value })}
        className={`mt-1 ${inputClass}`}
      />
    </label>
  );

  return (
    <form onSubmit={pay} className="mx-auto grid max-w-5xl gap-10 px-6 py-12 md:grid-cols-[1fr_340px]">
      <fieldset disabled={!!payment} className="space-y-8">
        <h1 className="text-3xl font-bold text-slate-900">Checkout</h1>
        <section className="space-y-4">
          <h2 className="font-semibold text-slate-900">Contact</h2>
          {!customer && (
            <p className="text-sm text-slate-500">
              Have an account?{" "}
              <Link href={`${base}/account`} className="font-semibold text-[var(--store)]">
                Sign in
              </Link>{" "}
              to see this order later.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Email</span>
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={saveCart} className={`mt-1 ${inputClass}`} />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Full name</span>
              <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={`mt-1 ${inputClass}`} />
            </label>
          </div>
        </section>
        {offered.length > 1 && (
          <section className="space-y-3">
            <h2 className="font-semibold text-slate-900">How do you want it?</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {offered.map((o) => (
                <label key={o.kind} className={`flex cursor-pointer items-center justify-between rounded-xl p-4 ring-2 ${delivery === o.kind ? "ring-[var(--store)]" : "ring-slate-200"}`}>
                  <span className="flex items-center gap-3">
                    <input type="radio" name="delivery" checked={delivery === o.kind} onChange={() => setDelivery(o.kind)} />
                    <span className="font-medium text-slate-900">{o.kind === "pickup" ? "Pick up in store" : o.label}</span>
                  </span>
                  <span className="text-sm font-semibold text-slate-700">{o.cents ? money(o.cents) : "Free"}</span>
                </label>
              ))}
            </div>
            {delivery === "pickup" && (
              <p className="text-sm text-slate-600">
                {quote?.pickup_note || "We'll email you when it's ready."}
                {business.contact.address && ` Pick up at ${business.contact.address.line1}, ${business.contact.address.city}.`}
              </p>
            )}
          </section>
        )}
        {delivery === "ship" && <section className="space-y-4">
          <h2 className="font-semibold text-slate-900">Shipping address</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("line1", "Address", { auto: "address-line1", span: true })}
            {field("line2", "Apartment, suite (optional)", { required: false, auto: "address-line2", span: true })}
            {field("city", "City", { auto: "address-level2" })}
            {field("region", "State / region", { required: false, auto: "address-level1" })}
            {field("postal_code", "ZIP / postal code", { auto: "postal-code" })}
            {field("country", "Country", { auto: "country" })}
          </div>
        </section>}
      </fieldset>

      <aside className="h-fit space-y-5 rounded-xl bg-slate-50 p-6">
        <h2 className="font-semibold text-slate-900">Order summary</h2>
        {quoteError && <ErrorNote>{quoteError}</ErrorNote>}
        {!quote ? (
          <Loading />
        ) : (
          <>
            <ul className="space-y-3">
              {quote.lines.map((l) => (
                <li key={`${l.product_id}:${l.variant_id}`} className="flex items-center gap-3 text-sm">
                  <ProductImage src={l.image_url} name={l.name} className="size-12 shrink-0 rounded-md" />
                  <span className="flex-1">
                    {l.name}
                    {l.variant_label && <span className="block text-xs text-slate-500">{l.variant_label}</span>}
                    <span className="text-slate-500">× {l.quantity}</span>
                  </span>
                  <span className="font-medium">{money(l.line_total_cents)}</span>
                </li>
              ))}
            </ul>
            {quote.problems.length > 0 && (
              <p className="text-sm text-amber-700">
                Some items aren&apos;t available and were left out.{" "}
                <Link href={`${base}/cart`} className="underline">
                  Review cart
                </Link>
              </p>
            )}
            <Summary quote={quote} />
            {business.has_gift_cards && <GiftCodeField host={host} total={quote.total_cents} gift={gift} onChange={setGift} disabled={!!payment} />}
            {gift && <p className="flex justify-between font-semibold text-slate-900"><span>To pay</span><span>{money(quote.total_cents - Math.min(gift.balance_cents, quote.total_cents))}</span></p>}
            <ErrorNote>{error}</ErrorNote>
            {payment ? (
              <CardStep start={payment} label="Pay" onAuthorized={(id) => place(details(id))} onBack={() => setPayment(undefined)} resume={details()} />
            ) : (
              <button
                type="submit"
                disabled={paying || quote.lines.length === 0}
                className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {paying ? "One moment…" : quote.total_cents - (gift ? Math.min(gift.balance_cents, quote.total_cents) : 0) === 0 && gift ? "Place order" : `Continue to payment · ${money(quote.total_cents - (gift ? Math.min(gift.balance_cents, quote.total_cents) : 0))}`}
              </button>
            )}
          </>
        )}
      </aside>
    </form>
  );
}

function Confirmation({ order, base, storeName, signedIn }: { order: Order; base: string; storeName: string; signedIn: boolean }) {
  return (
    <div className="mx-auto max-w-xl px-6 py-16 text-center">
      <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700">✓</div>
      <h1 className="mt-6 text-3xl font-bold text-slate-900">Thank you, {order.name.split(" ")[0]}!</h1>
      <p className="mt-2 text-slate-600">
        Order #{order.number} is confirmed. {storeName} will email {order.email} when it ships.
      </p>
      <div className="mt-8 rounded-xl bg-slate-50 p-6 text-left">
        <ul className="space-y-2 text-sm">
          {order.items.map((i) => (
            <li key={`${i.name}:${i.variant_label}`} className="flex justify-between">
              <span>
                {i.name}
                {i.variant_label && ` (${i.variant_label})`} × {i.quantity}
              </span>
              <span>{money(i.unit_price_cents * i.quantity)}</span>
            </li>
          ))}
        </ul>
        {order.discount_cents > 0 && (
          <p className="mt-3 flex justify-between text-sm text-green-700">
            <span>Discount ({order.discount_code})</span>
            <span>−{money(order.discount_cents)}</span>
          </p>
        )}
        <p className="mt-3 flex justify-between border-t border-slate-200 pt-3 font-semibold">
          <span>Total paid</span>
          <span>{money(order.total_cents)}</span>
        </p>
      </div>
      <div className="mt-8 flex justify-center gap-6 text-sm font-semibold">
        <Link href={`${base}/products`} className="text-[var(--store)]">
          Keep shopping
        </Link>
        {signedIn && (
          <Link href={`${base}/account`} className="text-slate-600">
            View your orders
          </Link>
        )}
      </div>
    </div>
  );
}
