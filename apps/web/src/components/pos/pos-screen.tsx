"use client";

import { useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { ProductImage } from "@/components/shop/price";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents } from "@/lib/money";
import type { Booking, Order, Product } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { timeIn } from "@/lib/when";
import { ScanBar, type ScannedItem } from "./scan-bar";
import { useCustomerScreen } from "./use-customer-screen";

interface Line { key: string; product_id?: string; variant_id?: string | null; booking_id?: string; name: string; price_cents: number; quantity: number }
interface Totals { subtotal_cents: number; discount_cents: number; tax_cents?: number; tax_label?: string; tip_cents: number; total_cents: number; gift_cents: number; due_cents: number; problems: string[]; code_error: string | null }
interface Sale { order: Order; status: "paid" | "waiting" | "failed" | "cancelled"; method: string | null; due_cents: number; change_cents: number; pay_url: string | null; reason: string | null }
interface Reader { id: string; label: string | null; status: string | null; device_type: string | null }

const TIPS = [0, 10, 15, 20];

/** The counter: tap products (or type an amount), then take cash, a card on the reader, or a QR code. */
export function PosScreen({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { business } = useBusiness();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: business.timezone });
  const { data: products } = useApi<Product[]>(`/businesses/${businessId}/products`);
  const { data: todays } = useApi<Booking[]>(`/businesses/${businessId}/bookings?start=${today}`);
  const readers = useApi<Reader[]>(`/businesses/${businessId}/pos/readers`);
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [custom, setCustom] = useState({ name: "", price: "" });
  const [tipPct, setTipPct] = useState(0);
  const [gift, setGift] = useState("");
  const [email, setEmail] = useState("");
  const [totals, setTotals] = useState<Totals>();
  const [sale, setSale] = useState<Sale>();
  const [cashOpen, setCashOpen] = useState(false);
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherRef, setOtherRef] = useState("");
  const [given, setGiven] = useState("");
  const [chosenReader, setReaderId] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  const screen = useCustomerScreen(businessId);
  const [askTip, setAskTip] = useState(true);
  const [askSign, setAskSign] = useState(false);
  const [screenOpen, setScreenOpen] = useState(false);
  const [waitingTip, setWaitingTip] = useState<{ method: "cash" | "reader" | "phone" | "other"; extra: object }>();
  const [signAsked, setSignAsked] = useState<string>();
  const [tipCents, setTipCents] = useState<number | null>(null); // the customer's answer on their screen

  const body = useCallback((extra: object = {}) => {
    const subtotal = lines.reduce((s, l) => s + l.price_cents * l.quantity, 0);
    return {
      items: lines.filter((l) => l.product_id).map((l) => ({ product_id: l.product_id, variant_id: l.variant_id ?? null, quantity: l.quantity })),
      custom: lines.filter((l) => !l.product_id && !l.booking_id).map((l) => ({ name: l.name, price_cents: l.price_cents, quantity: l.quantity })),
      bookings: lines.filter((l) => l.booking_id).map((l) => l.booking_id),
      tip_cents: tipCents ?? Math.round((subtotal * tipPct) / 100), gift_code: gift.trim() || null, email: email.trim() || null, ...extra,
    };
  }, [lines, tipPct, tipCents, gift, email]);

  // Live totals (discounts, sales and gift cards are worked out on the server).
  const key = JSON.stringify(body());
  useEffect(() => {
    if (!lines.length) return;
    let stop = false;
    const t = setTimeout(() => {
      api<Totals>(`/businesses/${businessId}/pos/quote`, { method: "POST", body: key }).then((r) => !stop && setTotals(r), (e: Error) => !stop && setError(e.message));
    }, 250);
    return () => { stop = true; clearTimeout(t); };
  }, [businessId, key, lines.length]);

  // While a card or phone payment is waiting, check every second.
  const waiting = sale?.status === "waiting" ? sale.order.id : undefined;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => {
      api<Sale>(`/businesses/${businessId}/pos/sales/${waiting}`).then(setSale, () => {});
    }, 1000);
    return () => clearInterval(t);
  }, [businessId, waiting]);

  function add(p: Product, variantId?: string) {
    const v = p.variants.find((x) => x.id === variantId);
    const k = `${p.id}:${variantId ?? ""}`;
    const price = v?.price_cents ?? p.price_cents;
    const name = v ? `${p.name} (${v.values.join(" / ")})` : p.name;
    setLines((cur) => cur.some((l) => l.key === k) ? cur.map((l) => (l.key === k ? { ...l, quantity: l.quantity + 1 } : l)) : [...cur, { key: k, product_id: p.id, variant_id: variantId ?? null, name, price_cents: price, quantity: 1 }]);
  }

  const addScanned = useCallback((item: ScannedItem) => {
    const k = `${item.product_id}:${item.variant_id ?? ""}`;
    setLines((cur) => cur.some((l) => l.key === k) ? cur.map((l) => (l.key === k ? { ...l, quantity: l.quantity + 1 } : l))
      : [...cur, { key: k, product_id: item.product_id, variant_id: item.variant_id, name: item.name, price_cents: item.price_cents, quantity: 1 }]);
  }, []);

  const addBooking = useCallback((b: Booking) => {
    const due = b.pack_credits ? 0 : Math.max(b.price_cents - (b.paid_cents - b.refunded_cents), 0);
    setLines((cur) => cur.some((l) => l.booking_id === b.id) ? cur
      : [...cur, { key: `b${b.id}`, booking_id: b.id, name: `${b.service_name} · ${b.name.split(" ")[0]}`, price_cents: due, quantity: 1 }]);
  }, []);

  // Opened from the schedule's Check out (?booking=...): start the sale with that booking.
  const params = useSearchParams();
  const wanted = params.get("booking");
  const [added, setAdded] = useState<string | null>(null);
  const toAdd = wanted && wanted !== added ? todays?.find((b) => b.id === wanted) : undefined;
  if (toAdd) {
    setAdded(wanted);
    addBooking(toAdd);
  }
  const unpaid = (todays ?? []).filter((b) => (b.status === "confirmed" || b.status === "completed") && !b.checked_out_at && !lines.some((l) => l.booking_id === b.id));

  function addCustom(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(custom.price);
    if (!cents) return;
    setLines([...lines, { key: `c${Date.now()}`, name: custom.name.trim() || "Custom amount", price_cents: cents, quantity: 1 }]);
    setCustom({ name: "", price: "" });
  }

  async function charge(method: "cash" | "reader" | "phone" | "other", extra: object = {}) {
    setBusy(true);
    setError(undefined);
    try {
      setSale(await api<Sale>(`/businesses/${businessId}/pos/sales`, { method: "POST", body: JSON.stringify(body({ method, ...extra })) }));
      setCashOpen(false);
      setOtherOpen(false);
      setOtherRef("");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  /** Pays, asking the customer for a tip on their screen first (when it's paired and that's on). */
  function pay(method: "cash" | "reader" | "phone" | "other", extra: object = {}) {
    if (screen.paired && askTip && totals && totals.due_cents > 0) {
      setWaitingTip({ method, extra });
      screen.show({ phase: "tip", tip_base_cents: totals.total_cents - totals.tip_cents, total_cents: totals.total_cents, due_cents: totals.due_cents, tip_options: [15, 20, 25] });
      return;
    }
    charge(method, extra);
  }

  async function saleAction(path: string) {
    if (!sale) return;
    try {
      setSale(await api<Sale>(`/businesses/${businessId}/pos/sales/${sale.order.id}/${path}`, { method: "POST" }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function next() {
    setSignAsked(undefined);
    setWaitingTip(undefined);
    setTipCents(null);
    setSale(undefined);
    setLines([]);
    setTotals(undefined);
    setTipPct(0);
    setGift("");
    setEmail("");
    setGiven("");
    setError(undefined);
  }

  const readerId = chosenReader ?? readers.data?.[0]?.id; // the first reader unless another is picked

  // The customer's tip arrived: take the payment with it.
  const tipAnswer = screen.status?.tip_cents;
  useEffect(() => {
    if (!waitingTip || tipAnswer == null) return;
    const { method, extra } = waitingTip;
    setWaitingTip(undefined); // eslint-disable-line react-hooks/set-state-in-effect -- reacting to the customer's answer
    setTipCents(tipAnswer);
    if (method === "cash") setCashOpen(true); // the cash form opens with the new total
    else charge(method, { ...extra, tip_cents: tipAnswer });
    // `charge` reads the current cart; only the answer matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipAnswer, waitingTip]);

  // Keep the customer screen showing where the sale is.
  const signed = screen.status?.signed;
  useEffect(() => {
    if (!screen.paired || waitingTip) return;
    if (!sale) {
      screen.show(lines.length && totals
        ? { phase: "cart", lines: lines.map((l) => ({ name: l.name, quantity: l.quantity, line_total_cents: l.price_cents * l.quantity })), total_cents: totals.total_cents, due_cents: totals.due_cents }
        : { phase: "idle" });
      return;
    }
    const base = { total_cents: sale.order.total_cents, due_cents: sale.due_cents, change_cents: sale.change_cents };
    if (sale.status === "waiting") screen.show({ ...base, phase: sale.method === "phone" ? "phone" : "reader", pay_url: sale.pay_url });
    else if (sale.status === "paid") {
      if (askSign && !signed && signAsked !== sale.order.id) {
        setSignAsked(sale.order.id); // eslint-disable-line react-hooks/set-state-in-effect -- ask once per sale
        screen.show({ ...base, phase: "sign", order_id: sale.order.id });
      } else if (!askSign || signed) screen.show({ ...base, phase: "done" });
    } else if (sale.status === "cancelled") screen.show({ phase: "idle" });
  }, [screen.paired, screen.show, sale, lines, totals, waitingTip, askSign, signed, signAsked]); // eslint-disable-line react-hooks/exhaustive-deps -- `screen` is a fresh object each render
  const shown = useMemo(() => (products ?? []).filter((p) => {
    const q = search.trim().toLowerCase();
    return p.status === "active" && p.sell_in_store !== false && (!q || p.name.toLowerCase().includes(q) || [p.sku, p.barcode, ...p.variants.flatMap((v) => [v.sku, v.barcode])].some((c) => c?.toLowerCase() === q));
  }), [products, search]);

  if (sale) return <SaleScreen sale={sale} signing={askSign && screen.paired && sale.status === "paid" ? (signed ? "signed" : "waiting") : undefined} onNext={next} onCancel={() => saleAction("cancel")} onRetry={() => saleAction("retry")} onSimulate={() => saleAction("simulate-tap")} error={error} />;
  if (setup) return <ReaderSetup businessId={businessId} onDone={() => { setSetup(false); readers.reload(); }} />;
  const due = totals?.due_cents ?? 0;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        {unpaid.length > 0 && (
          <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
            <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Today&apos;s appointments</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {unpaid.map((b) => (
                <button key={b.id} onClick={() => addBooking(b)} className="rounded-lg bg-indigo-50 px-3 py-2 text-left text-sm ring-1 ring-indigo-200 hover:bg-indigo-100">
                  <span className="block font-semibold text-indigo-900">{timeIn(b.starts_at, business.timezone)} · {b.name}</span>
                  <span className="block text-xs text-indigo-700">{b.service_name}{b.pack_credits ? " · class pack" : b.paid_cents - b.refunded_cents > 0 ? ` · ${money(b.paid_cents - b.refunded_cents)} paid online` : ""}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <ScanBar businessId={businessId} onItem={addScanned} />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products" aria-label="Search products" className={inputClass} />
        {!products ? <Loading /> : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {shown.map((p) => p.variants.length ? p.variants.map((v) => (
              <li key={v.id}><button onClick={() => add(p, v.id)} disabled={v.stock === 0} className="w-full rounded-xl bg-white p-3 text-left shadow-sm ring-1 ring-slate-200 hover:ring-indigo-400 disabled:opacity-40">
                <span className="block truncate text-sm font-medium text-slate-900">{p.name}</span>
                <span className="block truncate text-xs text-slate-500">{v.values.join(" / ")}</span>
                <span className="mt-1 block font-semibold">{money(v.price_cents ?? p.price_cents)}</span>
              </button></li>
            )) : (
              <li key={p.id}><button onClick={() => add(p)} disabled={p.stock === 0} className="w-full overflow-hidden rounded-xl bg-white text-left shadow-sm ring-1 ring-slate-200 hover:ring-indigo-400 disabled:opacity-40">
                <ProductImage src={p.images[0] ?? null} name={p.name} className="aspect-[4/3] w-full text-sm" />
                <span className="block p-3"><span className="block truncate text-sm font-medium text-slate-900">{p.name}</span><span className="block font-semibold">{money(p.price_cents)}</span>
                  {p.stock !== null && <span className="text-xs text-slate-400">{p.stock} in stock</span>}</span>
              </button></li>
            ))}
          </ul>
        )}
        <form onSubmit={addCustom} className="flex flex-wrap gap-2 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
          <input value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} placeholder="Custom item (e.g. Haircut)" aria-label="Custom item name" className={`min-w-40 flex-1 ${inputClass}`} />
          <input inputMode="decimal" value={custom.price} onChange={(e) => setCustom({ ...custom, price: e.target.value })} placeholder="$0.00" aria-label="Amount" className={`w-28 ${inputClass}`} />
          <Button type="submit" variant="secondary" disabled={!toCents(custom.price)}>Add</Button>
        </form>
      </div>

      <aside className="h-fit space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 lg:sticky lg:top-6">
        <div className="flex items-center justify-between">
          <p className="font-semibold text-slate-900">Current sale</p>
          <button onClick={() => setScreenOpen(!screenOpen)} className={`rounded-full px-2.5 py-1 text-xs font-medium ${screen.paired ? (screen.status?.online ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800") : "bg-slate-100 text-slate-600"}`}>
            🖥 {screen.paired ? (screen.status?.online ? "Customer screen on" : "Customer screen offline") : "Customer screen"}
          </button>
        </div>
        {screenOpen && (
          <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
            {!screen.status ? (
              <><p>Show the sale to the customer on a second tablet or phone: they choose a tip and sign there.</p><Button onClick={() => screen.start()}>Pair a customer screen</Button></>
            ) : !screen.paired ? (
              <><p>On the customer&apos;s device, open your store&apos;s <span className="font-mono">/display</span> page and enter:</p><p className="font-mono text-3xl font-bold tracking-widest">{screen.status.code ?? "expired"}</p>
                <button onClick={() => screen.start()} className="text-xs text-indigo-600">New code</button></>
            ) : (
              <>
                <label className="flex items-center gap-2"><input type="checkbox" checked={askTip} onChange={(e) => setAskTip(e.target.checked)} /> Ask the customer for a tip</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={askSign} onChange={(e) => setAskSign(e.target.checked)} /> Ask for a signature after paying</label>
                <button onClick={() => screen.forget()} className="text-xs text-slate-500 hover:text-red-600">Unpair</button>
              </>
            )}
          </div>
        )}
        {waitingTip && (
          <div className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">
            <p className="font-medium">The customer is choosing a tip on their screen…</p>
            <button onClick={() => { const w = waitingTip; setWaitingTip(undefined); charge(w.method, w.extra); }} className="mt-1 text-xs underline">Skip the tip</button>
          </div>
        )}
        {lines.length === 0 ? <p className="py-8 text-center text-sm text-slate-400">Tap a product or add an amount.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                {l.booking_id ? (
                  <button onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="text-xs text-slate-400 hover:text-rose-600" aria-label={`Remove ${l.name}`}>Remove</button>
                ) : (
                  <>
                    <button onClick={() => setLines(lines.flatMap((x) => (x.key === l.key ? (x.quantity > 1 ? [{ ...x, quantity: x.quantity - 1 }] : []) : [x])))} className="size-7 rounded ring-1 ring-slate-300" aria-label={`One less ${l.name}`}>−</button>
                    <span className="w-5 text-center">{l.quantity}</span>
                    <button onClick={() => setLines(lines.map((x) => (x.key === l.key ? { ...x, quantity: x.quantity + 1 } : x)))} className="size-7 rounded ring-1 ring-slate-300" aria-label={`One more ${l.name}`}>+</button>
                  </>
                )}
                <span className="w-16 text-right font-medium">{money(l.price_cents * l.quantity)}</span>
              </li>
            ))}
          </ul>
        )}
        {lines.length > 0 && (
          <>
            <div>
              <p className="text-xs font-medium text-slate-500">Tip</p>
              <div className="mt-1 flex gap-1">{TIPS.map((t) => <button key={t} onClick={() => { setTipPct(t); setTipCents(null); }} className={`flex-1 rounded-md py-1.5 text-sm ring-1 ${tipPct === t ? "bg-slate-900 text-white ring-slate-900" : "ring-slate-300"}`}>{t ? `${t}%` : "None"}</button>)}</div>
            </div>
            <input value={gift} onChange={(e) => setGift(e.target.value.toUpperCase())} placeholder="Gift card code (optional)" aria-label="Gift card code" className={`font-mono text-sm ${inputClass}`} />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email a receipt (optional)" aria-label="Receipt email" className={`text-sm ${inputClass}`} />
            {totals && (
              <dl className="space-y-1 border-t border-slate-100 pt-3 text-sm">
                {totals.discount_cents > 0 && <div className="flex justify-between text-green-700"><dt>Discounts</dt><dd>−{money(totals.discount_cents)}</dd></div>}
                {(totals.tax_cents ?? 0) > 0 && <div className="flex justify-between"><dt>{totals.tax_label ?? "Sales tax"}</dt><dd>{money(totals.tax_cents ?? 0)}</dd></div>}
                {totals.tip_cents > 0 && <div className="flex justify-between"><dt>Tip</dt><dd>{money(totals.tip_cents)}</dd></div>}
                {totals.gift_cents > 0 && <div className="flex justify-between text-green-700"><dt>Gift card</dt><dd>−{money(totals.gift_cents)}</dd></div>}
                <div className="flex justify-between text-xl font-bold"><dt>To pay</dt><dd>{money(due)}</dd></div>
                {totals.problems.map((p) => <p key={p} className="text-xs text-amber-700">{p}</p>)}
              </dl>
            )}
            <ErrorNote>{error}</ErrorNote>
            {cashOpen ? (
              <form onSubmit={(e) => { e.preventDefault(); charge("cash", { cash_given_cents: toCents(given) ?? due }); }} className="space-y-2 rounded-lg bg-slate-50 p-3">
                <p className="text-sm font-medium">Cash handed over</p>
                <div className="flex flex-wrap gap-1">{[due, Math.ceil(due / 1000) * 1000, Math.ceil(due / 2000) * 2000, Math.ceil(due / 5000) * 5000].filter((v, i, a) => v > 0 && a.indexOf(v) === i).map((v) => (
                  <button key={v} type="button" onClick={() => setGiven((v / 100).toFixed(2))} className="rounded-md bg-white px-2 py-1 text-sm ring-1 ring-slate-300">{money(v)}</button>
                ))}</div>
                <input inputMode="decimal" autoFocus value={given} onChange={(e) => setGiven(e.target.value)} placeholder={(due / 100).toFixed(2)} aria-label="Cash given" className={inputClass} />
                {toCents(given) !== null && (toCents(given) ?? 0) >= due && <p className="text-sm font-semibold text-green-700">Change: {money((toCents(given) ?? 0) - due)}</p>}
                <div className="flex gap-2"><Button type="submit" disabled={busy}>Done</Button><Button type="button" variant="secondary" onClick={() => setCashOpen(false)}>Back</Button></div>
              </form>
            ) : otherOpen ? (
              <form onSubmit={(e) => { e.preventDefault(); pay("other", { other_ref: otherRef.trim() || null }); }} className="space-y-2 rounded-lg bg-slate-50 p-3">
                <p className="text-sm font-medium">Charge {money(due)} on your other card machine (Square, Clover…), then confirm here.</p>
                <input value={otherRef} onChange={(e) => setOtherRef(e.target.value)} maxLength={60} placeholder="Its receipt or approval number (optional)" aria-label="Receipt number" className={inputClass} />
                <div className="flex gap-2"><Button type="submit" disabled={busy}>It&apos;s paid</Button><Button type="button" variant="secondary" onClick={() => setOtherOpen(false)}>Back</Button></div>
              </form>
            ) : due === 0 && totals ? (
              <Button className="w-full" disabled={busy || !!totals.problems.length} onClick={() => charge("cash")}>Complete (paid by gift card)</Button>
            ) : (
              <div className="grid gap-2">
                <div className="flex gap-2">
                  <Button className="flex-1" disabled={busy || !totals || !readerId || !!totals.problems.length} onClick={() => pay("reader", { reader_id: readerId })}>💳 Card reader</Button>
                  {readers.data && readers.data.length > 1 && (
                    <select value={readerId} onChange={(e) => setReaderId(e.target.value)} aria-label="Reader" className="rounded-lg px-2 text-sm ring-1 ring-slate-300">
                      {readers.data.map((r) => <option key={r.id} value={r.id}>{r.label ?? r.id}</option>)}
                    </select>
                  )}
                </div>
                <Button variant="secondary" disabled={busy || !totals || !!totals.problems.length} onClick={() => pay("phone")}>📱 Pay on their phone (QR)</Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" disabled={busy || !totals || !!totals.problems.length} onClick={() => (screen.paired && askTip && tipCents === null ? pay("cash") : setCashOpen(true))}>💵 Cash</Button>
                  <Button variant="secondary" disabled={busy || !totals || !!totals.problems.length} onClick={() => setOtherOpen(true)}>🧾 Other machine</Button>
                </div>
                {readers.data?.length === 0 && manager && <button onClick={() => setSetup(true)} className="text-xs text-indigo-600">Pair a card reader</button>}
              </div>
            )}
          </>
        )}
        {lines.length === 0 && manager && <button onClick={() => setSetup(true)} className="text-xs text-slate-500 hover:text-slate-800">Card readers…</button>}
      </aside>
    </div>
  );
}

function SaleScreen({ sale, signing, onNext, onCancel, onRetry, onSimulate, error }: { sale: Sale; signing?: "waiting" | "signed"; onNext: () => void; onCancel: () => void; onRetry: () => void; onSimulate: () => void; error?: string }) {
  const [qr, setQr] = useState<string>();
  useEffect(() => {
    if (sale.pay_url) QRCode.toDataURL(sale.pay_url, { width: 280, margin: 1 }).then(setQr, () => {});
  }, [sale.pay_url]);
  return (
    <div className="mx-auto max-w-md rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
      <p className="text-sm text-slate-500">Order #{sale.order.number}</p>
      <p className="mt-1 text-4xl font-bold text-slate-900">{money(sale.due_cents)}</p>
      {sale.status === "paid" && (
        <>
          <p className="mt-6 text-5xl">✅</p>
          <p className="mt-2 text-lg font-semibold text-green-700">Paid{sale.method === "cash" ? " in cash" : sale.method === "gift" ? " by gift card" : sale.method === "other" ? " on your other card machine" : ""}</p>
          {sale.change_cents > 0 && <p className="mt-2 text-2xl font-bold">Change: {money(sale.change_cents)}</p>}
          {signing === "waiting" && <p className="mt-3 text-sm text-indigo-700">The customer is signing on their screen…</p>}
          {signing === "signed" && <p className="mt-3 text-sm text-green-700">✍️ Signed</p>}
          <Button className="mt-6 w-full" onClick={onNext}>New sale</Button>
        </>
      )}
      {sale.status === "waiting" && sale.method === "reader" && (
        <>
          <p className="mt-6 animate-pulse text-5xl">💳</p>
          <p className="mt-2 font-semibold text-slate-900">Ask the customer to tap, insert or swipe their card on the reader</p>
          {process.env.NODE_ENV !== "production" && <button onClick={onSimulate} className="mt-3 text-xs text-indigo-600 underline">Simulate a card tap (test reader)</button>}
        </>
      )}
      {sale.status === "waiting" && sale.method === "phone" && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- generated QR code */}
          {qr ? <img src={qr} alt="QR code to pay" className="mx-auto mt-6 size-60" /> : <Loading />}
          <p className="mt-2 font-semibold text-slate-900">Customer scans to pay with Apple Pay, Google Pay or card</p>
          <p className="mt-1 break-all text-xs text-slate-400">{sale.pay_url}</p>
        </>
      )}
      {sale.status === "failed" && (
        <>
          <p className="mt-6 text-5xl">⚠️</p>
          <p className="mt-2 font-semibold text-red-700">{sale.reason ?? "The payment didn't go through"}</p>
          <Button className="mt-4 w-full" onClick={onRetry}>Try another card</Button>
        </>
      )}
      {sale.status === "cancelled" && (
        <>
          <p className="mt-6 font-semibold text-slate-600">Sale cancelled. Nothing was charged.</p>
          <Button className="mt-6 w-full" onClick={onNext}>New sale</Button>
        </>
      )}
      {(sale.status === "waiting" || sale.status === "failed") && <button onClick={onCancel} className="mt-6 text-sm text-slate-500 hover:text-red-600">Cancel sale</button>}
      <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
    </div>
  );
}

export function ReaderSetup({ businessId, onDone }: { businessId: string; onDone?: () => void }) {
  const { data: readers, reload } = useApi<Reader[]>(`/businesses/${businessId}/pos/readers`);
  const [v, setV] = useState({ registration_code: "", label: "Front counter", line1: "", city: "", state: "", postal_code: "" });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });

  async function pair(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/businesses/${businessId}/pos/readers`, { method: "POST", body: JSON.stringify({ ...v, line1: v.line1 || null, city: v.city || null, state: v.state || null, postal_code: v.postal_code || null }) });
      reload();
      setV({ ...v, registration_code: "" });
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {onDone && <button onClick={onDone} className="text-sm text-slate-500 hover:text-slate-800">← Back to the counter</button>}
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold text-slate-900">Card readers</h2>
        <p className="mt-1 text-sm text-slate-500">Works with Stripe smart readers (e.g. BBPOS WisePOS E or Stripe Reader S700), bought from your Stripe dashboard. Turn the reader on, connect it to Wi-Fi, and enter the code it shows.</p>
        <ul className="mt-4 divide-y divide-slate-100 text-sm">
          {(readers ?? []).map((r) => (
            <li key={r.id} className="flex items-center justify-between py-2"><span>{r.label ?? r.id} <span className="text-xs text-slate-400">{r.device_type}</span></span>
              <span className={r.status === "online" ? "text-green-700" : "text-slate-400"}>{r.status}</span></li>
          ))}
        </ul>
        <form onSubmit={pair} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <input required value={v.registration_code} onChange={set("registration_code")} placeholder="Code on the reader's screen" aria-label="Registration code" className={inputClass} />
            <input value={v.label} onChange={set("label")} placeholder="Name (e.g. Front counter)" aria-label="Reader name" className={inputClass} />
          </div>
          {readers?.length === 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <p className="text-xs text-slate-500 sm:col-span-2">Your store&apos;s address (needed once, for the first reader):</p>
              <input value={v.line1} onChange={set("line1")} placeholder="Street address" aria-label="Street" className={`sm:col-span-2 ${inputClass}`} />
              <input value={v.city} onChange={set("city")} placeholder="City" aria-label="City" className={inputClass} />
              <div className="flex gap-2"><input value={v.state} onChange={set("state")} placeholder="State" aria-label="State" className={inputClass} /><input value={v.postal_code} onChange={set("postal_code")} placeholder="ZIP" aria-label="ZIP" className={inputClass} /></div>
            </div>
          )}
          <ErrorNote>{error}</ErrorNote>
          <Button type="submit" disabled={busy}>{busy ? "Pairing…" : "Pair reader"}</Button>
          <p className="text-xs text-slate-400">Testing? Use the code <span className="font-mono">simulated-wpe</span> for Stripe&apos;s simulated reader.</p>
        </form>
      </div>
    </div>
  );
}
