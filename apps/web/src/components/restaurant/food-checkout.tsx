"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { GiftCodeField, type AppliedGift } from "@/components/gift-cards/gift-code-field";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import type { StoreContext } from "@/components/store-shell";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { clearBag, useBag } from "@/lib/bag";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import { rememberTable, useTable } from "@/lib/table";
import type { BagQuote, Customer, FoodOrder, PublicMenu } from "@/lib/types";
import { dayIn, timeIn } from "@/lib/when";

const TIPS = [0, 10, 15, 20];

export function FoodCheckout({ business, host, base }: StoreContext) {
  const router = useRouter();
  const bag = useBag(host);
  const customer = useCustomerEmail(host);
  const [menu, setMenu] = useState<PublicMenu>();
  const [chosenKind, setKind] = useState<"pickup" | "delivery">("pickup");
  const table = useTable(host);
  const atTable = !!table && !!menu?.ordering.tables?.includes(table);
  const kind: "pickup" | "delivery" | "table" = atTable ? "table" : chosenKind;
  const [when, setWhen] = useState<string>("asap");
  const [tipPercent, setTipPercent] = useState(15);
  const [quote, setQuote] = useState<BagQuote>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState({ line1: "", line2: "", city: "", region: "", postal_code: "", country: "US" });
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [payment, setPayment] = useState<PaymentStart>();
  const [gift, setGift] = useState<AppliedGift>();

  // Sends the order (with a card, only once it's approved) and opens its tracking page.
  async function submit(body: string) {
    const placed = await shopApi<{ order: FoodOrder; access_key: string }>(host, "/food-orders", { method: "POST", customer, body });
    clearBag(host);
    router.push(`${base}/order/${placed.order.id}?key=${encodeURIComponent(placed.access_key)}`);
  }

  // Back from a payment method that left the page (some banks and wallets): finish that order.
  useEffect(() => {
    const back = resumedPayment();
    if (back) submit(JSON.stringify({ ...JSON.parse(back.saved), payment_intent_id: back.intentId })).catch((err: Error) => setError(err.message));
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    shopApi<PublicMenu>(host, "/menu").then((m) => {
      setMenu(m);
      if (!m.ordering.pickup && m.ordering.delivery) setKind("delivery");
      if (!m.ordering.open_now && m.ordering.later_times[0]) setWhen(m.ordering.later_times[0]);
    }, (e: Error) => setError(e.message));
  }, [host]);

  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then((c) => {
      setName((n) => n || c.display_name);
      setEmail((e) => e || c.email);
    }, () => {});
  }, [customer, host]);

  // Price the bag (the tip is a share of the food, worked out from the subtotal).
  const lines = bag?.map(({ item_id, quantity, choices, notes }) => ({ item_id, quantity, choices, notes }));
  const linesKey = JSON.stringify(lines);
  const [subtotal, setSubtotal] = useState(0);
  const tip = Math.round((subtotal * tipPercent) / 100);
  useEffect(() => {
    if (!lines?.length) return;
    let cancelled = false;
    shopApi<BagQuote>(host, "/menu/quote", { method: "POST", body: JSON.stringify({ lines, kind, table: atTable ? table : null, tip_cents: tip }) }).then(
      (q) => {
        if (cancelled) return;
        setQuote(q);
        setSubtotal(q.subtotal_cents);
      },
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
    // `lines` is rebuilt every render; its JSON is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, linesKey, kind, table, atTable, tip]);

  if (bag === undefined || !menu) return error ? <div className="mx-auto max-w-xl px-6 py-24"><ErrorNote>{error}</ErrorNote></div> : <Loading />;
  if (bag.length === 0) {
    return (
      <div className="py-24 text-center">
        <p className="text-slate-500">Your order is empty.</p>
        <Link href={`${base}/menu`} className="mt-4 inline-block font-semibold text-[var(--store)]">See the menu</Link>
      </div>
    );
  }
  const o = menu.ordering;

  function details(paymentIntentId: string | null = null) {
    return JSON.stringify({
      lines,
      kind,
      table: atTable ? table : null,
      tip_cents: tip,
      name,
      email,
      phone: phone.trim() || null,
      notes: notes.trim() || null,
      scheduled_for: atTable || when === "asap" ? null : when,
      address: kind === "delivery" ? { ...address, line2: address.line2 || null, region: address.region || null } : null,
      payment_intent_id: paymentIntentId,
      gift_code: gift?.code ?? null,
    });
  }

  // Step 1: check and price it on the server, then pay by card (test mode places it straight away).
  async function place(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const start = await shopApi<PaymentStart>(host, "/food-orders/pay", { method: "POST", customer, body: details() });
      if (start.required) {
        setPayment(start);
        setBusy(false);
      } else {
        await submit(details());
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const field = (key: keyof typeof address, label: string, required = true, span = false) => (
    <label className={`block text-sm font-medium text-slate-700 ${span ? "sm:col-span-2" : ""}`}>
      {label}
      <input required={required} value={address[key]} onChange={(e) => setAddress({ ...address, [key]: e.target.value })} className={`mt-1 ${inputClass}`} />
    </label>
  );
  const option = (on: boolean) => `flex-1 rounded-lg px-4 py-3 text-sm font-semibold ring-1 ${on ? "bg-slate-900 text-white ring-slate-900" : "ring-slate-300 hover:ring-slate-500"}`;

  return (
    <form onSubmit={place} className="mx-auto grid max-w-5xl gap-10 px-6 py-12 md:grid-cols-[1fr_340px]">
      <fieldset disabled={!!payment} className="space-y-8">
        <h1 className="text-3xl font-bold text-slate-900">Checkout</h1>
        {atTable ? (
          <section className="flex items-center gap-4 rounded-xl bg-[var(--store)] p-5 text-white">
            <span className="text-3xl" aria-hidden>🍽️</span>
            <div className="flex-1">
              <p className="text-lg font-bold">Table {table}</p>
              <p className="text-sm opacity-90">Order and pay here. We&apos;ll bring it to your table.</p>
            </div>
            <button type="button" onClick={() => rememberTable(host, null)} className="text-xs font-semibold underline opacity-90">Not at a table?</button>
          </section>
        ) : <section className="space-y-3">
          <h2 className="font-semibold text-slate-900">How would you like it?</h2>
          <div className="flex gap-3">
            {o.pickup && <button type="button" onClick={() => setKind("pickup")} className={option(kind === "pickup")}>Pickup</button>}
            {o.delivery && (
              <button type="button" onClick={() => setKind("delivery")} className={option(kind === "delivery")}>
                Delivery {o.delivery_fee_cents ? `(+${money(o.delivery_fee_cents)})` : "(free)"}
              </button>
            )}
          </div>
          {kind === "delivery" && o.delivery_area && <p className="text-sm text-slate-500">We deliver {o.delivery_area.toLowerCase().startsWith("within") ? "" : "to "}{o.delivery_area}.</p>}
          <label className="block text-sm font-medium text-slate-700">
            When
            <select value={when} onChange={(e) => setWhen(e.target.value)} className={`mt-1 ${inputClass}`}>
              {o.open_now && <option value="asap">As soon as possible (about {o.prep_minutes + (kind === "delivery" ? 25 : 0)} min)</option>}
              {o.later_times.map((t) => (
                <option key={t} value={t}>
                  {dayIn(t, o.timezone, "short")}, {timeIn(t, o.timezone)}
                </option>
              ))}
            </select>
          </label>
        </section>}

        <section className="space-y-3">
          <h2 className="font-semibold text-slate-900">Your details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">Name<input required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
            <label className="block text-sm font-medium text-slate-700">Phone{atTable && <span className="font-normal text-slate-400"> (optional)</span>}<input required={!atTable} type="tel" autoComplete="tel" pattern="[0-9+()\-. ]{5,40}" value={phone} onChange={(e) => setPhone(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2">Email<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
          </div>
        </section>

        {kind === "delivery" && (
          <section className="space-y-3">
            <h2 className="font-semibold text-slate-900">Delivery address</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {field("line1", "Address", true, true)}
              {field("line2", "Apartment, floor, door code (optional)", false, true)}
              {field("city", "City")}
              {field("postal_code", "ZIP / postal code")}
            </div>
          </section>
        )}

        <label className="block text-sm font-medium text-slate-700">
          Note for the restaurant (optional)
          <input maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Allergies, cutlery, where to leave it…" className={`mt-1 ${inputClass}`} />
        </label>
      </fieldset>

      <aside className="h-fit space-y-4 rounded-xl bg-slate-50 p-6">
        <h2 className="font-semibold text-slate-900">Your order</h2>
        {!quote ? (
          <Loading />
        ) : (
          <>
            <ul className="space-y-2 text-sm">
              {quote.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>
                    {l.quantity} × {l.name}
                    {l.choices.length > 0 && <span className="block text-xs text-slate-500">{l.choices.map((c) => c.option).join(", ")}</span>}
                  </span>
                  <span>{money(l.line_total_cents)}</span>
                </li>
              ))}
            </ul>
            {quote.problems.map((p) => (
              <p key={p} className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">{p}</p>
            ))}
            <div>
              <p className="text-sm font-medium text-slate-700">Tip</p>
              <div className="mt-1 flex gap-2">
                {TIPS.map((p) => (
                  <button key={p} type="button" disabled={!!payment} onClick={() => setTipPercent(p)} className={`flex-1 rounded-lg py-1.5 text-sm ring-1 ${tipPercent === p ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300"}`}>
                    {p ? `${p}%` : "None"}
                  </button>
                ))}
              </div>
            </div>
            <dl className="space-y-1 border-t border-slate-200 pt-3 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(quote.subtotal_cents)}</dd></div>
              {(quote.tax_cents ?? 0) > 0 && <div className="flex justify-between"><dt>{quote.tax_label ?? "Sales tax"}</dt><dd>{money(quote.tax_cents ?? 0)}</dd></div>}
              {quote.delivery_fee_cents > 0 && <div className="flex justify-between"><dt>Delivery</dt><dd>{money(quote.delivery_fee_cents)}</dd></div>}
              {quote.tip_cents > 0 && <div className="flex justify-between"><dt>Tip</dt><dd>{money(quote.tip_cents)}</dd></div>}
              <div className="flex justify-between pt-1 text-base font-semibold"><dt>Total</dt><dd>{money(quote.total_cents)}</dd></div>
            </dl>
            {business.has_gift_cards && <GiftCodeField host={host} total={quote.total_cents} gift={gift} onChange={setGift} disabled={!!payment} />}
            <ErrorNote>{error}</ErrorNote>
            {payment ? (
              <CardStep start={payment} label="Pay" onAuthorized={(id) => submit(details(id))} onBack={() => setPayment(undefined)} resume={details()} />
            ) : (
              <button type="submit" disabled={busy || quote.problems.length > 0 || !quote.lines.length} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
                {busy ? "One moment…" : gift && gift.balance_cents >= quote.total_cents ? "Place order" : `Continue to payment · ${money(quote.total_cents - (gift ? Math.min(gift.balance_cents, quote.total_cents) : 0))}`}
              </button>
            )}
            <Link href={`${base}/menu`} className="block text-center text-sm text-slate-500 hover:text-slate-800">Add more</Link>
          </>
        )}
        <p className="text-xs text-slate-400">{business.name}</p>
      </aside>
    </form>
  );
}
