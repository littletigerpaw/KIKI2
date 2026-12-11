"use client";

import { type ProfileChoice, ProfilePicker } from "@/components/shop/profile-picker";
import { SmsOptIn } from "@/components/reminders/sms-opt-in";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { GiftCodeField, type AppliedGift } from "@/components/gift-cards/gift-code-field";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import { DiscountCode, codeOff, type AppliedCode } from "@/components/shop/discount-code";
import { ErrorNote, inputClass } from "@/components/ui";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Customer, Rental, RentalItem } from "@/lib/types";
import { words, clock, per, plural } from "./rate";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Choose when, how long and how many; see what's free; pay. */
interface Quote { nights: { date: string; price_cents: number; label: string }[]; cleaning_fee_cents: number; subtotal_cents: number; tax_cents: number; total_cents: number }

export function RentBox({ item, host, base, timeZone, giftCards, taxPercent = 0 }: { item: RentalItem; host: string; base: string; timeZone: string; giftCards: boolean; taxPercent?: number }) {
  const router = useRouter();
  const customer = useCustomerEmail(host);
  const hourly = item.rate_unit === "hour";
  const [length, setLength] = useState(item.min_length);
  const [quantity, setQuantity] = useState(1);
  const [month, setMonth] = useState(() => iso(new Date()).slice(0, 7));
  const [day, setDay] = useState<string>();
  const [start, setStart] = useState<string>();
  const [days, setDays] = useState<{ date: string; left: number }[]>();
  const [slots, setSlots] = useState<{ start: string; left: number }[]>();
  const [v, setV] = useState({ name: "", email: "", phone: "", notes: "" });
  const [gift, setGift] = useState<AppliedGift>();
  const [discount, setDiscount] = useState<AppliedCode | null>(null);
  const [smsOk, setSmsOk] = useState(false);
  const [payment, setPayment] = useState<PaymentStart>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then((c) => setV((x) => ({ ...x, name: x.name || c.display_name, email: x.email || c.email })), () => {});
  }, [customer, host]);

  // Daily/nightly: what's free each day of the month for this length.
  useEffect(() => {
    if (hourly) return;
    let stop = false;
    shopApi<{ date: string; left: number }[]>(host, `/rentals/${item.id}/calendar?month=${month}&length=${length}`).then((d) => !stop && setDays(d), () => {});
    return () => { stop = true; };
  }, [host, item.id, hourly, month, length]);

  // Hourly: start times on the chosen day.
  useEffect(() => {
    if (!hourly || !day) return;
    let stop = false;
    shopApi<{ start: string; left: number }[]>(host, `/rentals/${item.id}/times?day=${day}&hours=${length}`).then((s) => !stop && setSlots(s), () => {});
    return () => { stop = true; };
  }, [host, item.id, hourly, day, length]);

  useEffect(() => {
    const back = resumedPayment();
    if (back) place(JSON.stringify({ ...JSON.parse(back.saved), payment_intent_id: back.intentId })).catch((e: Error) => setError(e.message));
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const freeOn = hourly ? slots?.find((s) => s.start === start)?.left : days?.find((d) => d.date === day)?.left;
  const ready = hourly ? !!start : !!day;
  const w = words(item.kind, item.rate_unit);
  const [pet, setPet] = useState<{ choice: ProfileChoice; ok: boolean }>({ choice: null, ok: true }); // boarding: which pet is staying
  // Stays: priced night by night (weekends, seasons) plus a cleaning fee, by the API.
  const priced = !hourly && (item.weekend_price_cents != null || (item.seasons?.length ?? 0) > 0 || (item.cleaning_fee_cents ?? 0) > 0 || item.tax_percent != null);
  const [quote, setQuote] = useState<Quote>();
  useEffect(() => {
    if (!priced || !day) return;
    let stale = false;
    shopApi<Quote>(host, `/rentals/${item.id}/quote?start_date=${day}&length=${length}&quantity=${quantity}`).then((q) => { if (!stale) setQuote(q); }, () => {});
    return () => { stale = true; };
  }, [priced, day, length, quantity, host, item.id]);
  const [guests, setGuests] = useState(1);
  const listPrice = priced && quote ? quote.subtotal_cents : item.price_cents * length * quantity;
  const off = codeOff(listPrice, discount);
  const before = listPrice - off;
  const taxCents = priced && quote && quote.subtotal_cents > 0 ? Math.round((before * quote.tax_cents) / quote.subtotal_cents) : Math.round((before * taxPercent) / 100);
  const total = before + taxCents;
  const due = total - (gift ? Math.min(gift.balance_cents, total) : 0);

  function details(paymentIntentId: string | null = null) {
    return JSON.stringify({
      item_id: item.id, start_date: hourly ? null : day, start: hourly ? start : null, length, quantity, ...(pet.choice ?? {}),
      guests: item.max_guests ? guests : null,
      name: v.name, email: v.email, phone: v.phone || null, notes: v.notes || null, gift_code: gift?.code ?? null, discount_code: discount?.code ?? null, payment_intent_id: paymentIntentId, sms_ok: smsOk,
    });
  }

  async function place(body: string) {
    const placed = await shopApi<{ rental: Rental; access_key: string }>(host, "/rentals", { method: "POST", customer, body });
    router.push(`${base}/rental/${placed.rental.id}?key=${encodeURIComponent(placed.access_key)}`);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const p = await shopApi<PaymentStart>(host, "/rentals/pay", { method: "POST", customer, body: details() });
      if (p.required) setPayment(p);
      else await place(details());
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  const first = new Date(`${month}-01T12:00:00`);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const shift = (n: number) => { const d = new Date(first); d.setMonth(d.getMonth() + n); setMonth(iso(d).slice(0, 7)); setDay(undefined); };
  const lengths = Array.from({ length: Math.min(item.max_length, hourly ? 12 : 30) - item.min_length + 1 }, (_, i) => item.min_length + i);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });

  if (payment) {
    return (
      <div className="space-y-4 rounded-2xl p-5 ring-1 ring-slate-200">
        <p className="font-semibold text-slate-900">{quantity > 1 ? `${quantity} × ` : ""}{item.name} · {plural(item.rate_unit, length)}</p>
        <CardStep start={payment} label="Pay" onAuthorized={(id) => place(details(id))} onBack={() => setPayment(undefined)} resume={details()} />
        {item.deposit_cents > 0 && <p className="text-xs text-slate-500">Your card is kept on file securely with Stripe for the {money(item.deposit_cents)} damage deposit. It&apos;s only charged if something comes back damaged.</p>}
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl p-5 ring-1 ring-slate-200">
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium text-slate-700">How long
          <select value={length} onChange={(e) => { setLength(Number(e.target.value)); setStart(undefined); }} className={`mt-1 ${inputClass}`}>
            {lengths.map((n) => <option key={n} value={n}>{plural(item.rate_unit, n)}</option>)}
          </select>
        </label>
        {item.units > 1 && (
          <label className="text-sm font-medium text-slate-700">How many
            <select value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className={`mt-1 ${inputClass}`}>
              {Array.from({ length: Math.min(item.units, 20) }, (_, i) => i + 1).map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>

      {hourly ? (
        <div className="space-y-3">
          <label className="block text-sm font-medium text-slate-700">Day<input type="date" min={iso(new Date())} value={day ?? ""} onChange={(e) => { setDay(e.target.value); setStart(undefined); }} className={`mt-1 ${inputClass}`} /></label>
          {day && slots && (slots.length === 0 ? <p className="text-sm text-slate-500">No times left that day.</p> : (
            <div className="grid grid-cols-4 gap-2">
              {slots.map((s) => (
                <button key={s.start} type="button" disabled={s.left < quantity} onClick={() => setStart(s.start)}
                  className={`rounded-lg py-2 text-sm font-medium ring-1 disabled:text-slate-300 disabled:line-through ${start === s.start ? "bg-[var(--store)] text-white ring-[var(--store)]" : "ring-slate-300 hover:ring-slate-500"}`}>
                  {new Date(s.start).toLocaleTimeString(undefined, { timeZone, hour: "numeric", minute: "2-digit" })}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => shift(-1)} disabled={month <= iso(new Date()).slice(0, 7)} className="px-2 text-lg disabled:text-slate-300" aria-label="Previous month">‹</button>
            <span className="text-sm font-semibold text-slate-900">{first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
            <button type="button" onClick={() => shift(1)} className="px-2 text-lg" aria-label="Next month">›</button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="text-slate-400">{d}</span>)}
            {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
            {(days ?? []).map((d) => (
              <button key={d.date} type="button" disabled={d.left < quantity} onClick={() => setDay(d.date)}
                className={`rounded-md py-2 text-sm ${day === d.date ? "bg-[var(--store)] font-semibold text-white" : d.left >= quantity ? "font-medium text-slate-900 hover:bg-slate-100" : "text-slate-300"}`}>
                {Number(d.date.slice(8))}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {`${w.startTime} ${clock(item.pickup_time)}, ${w.endTime.toLowerCase()} ${clock(item.return_time)}.`} Pick the {w.startDay} day.
          </p>
        </div>
      )}

      {ready && freeOn !== undefined && freeOn < quantity && <p className="text-sm text-amber-700">Only {freeOn} left then.</p>}
      {ready && item.max_guests && (
        <label className="flex items-center justify-between text-sm text-slate-700">Guests
          <select value={guests} onChange={(e) => setGuests(Number(e.target.value))} className="rounded-md border-0 px-2 py-1 ring-1 ring-slate-300">
            {Array.from({ length: item.max_guests * quantity }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      )}
      {ready && priced && quote && (
        <dl className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
          {quote.nights.map((n) => (
            <div key={n.date} className="flex justify-between"><dt className="text-slate-600">{new Date(`${n.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}{n.label ? ` · ${n.label}` : ""}{quantity > 1 ? ` × ${quantity}` : ""}</dt><dd className="text-slate-900">{money(n.price_cents * quantity)}</dd></div>
          ))}
          {quote.cleaning_fee_cents > 0 && <div className="flex justify-between"><dt className="text-slate-600">Cleaning fee</dt><dd className="text-slate-900">{money(quote.cleaning_fee_cents)}</dd></div>}
          {quote.tax_cents > 0 && <div className="flex justify-between"><dt className="text-slate-600">Taxes</dt><dd className="text-slate-900">{money(taxCents)}</dd></div>}
        </dl>
      )}
      {ready && (
        <div className="space-y-3 border-t border-slate-100 pt-4">
          {item.kind === "boarding" && <ProfilePicker host={host} customer={customer} onChange={(choice, ok) => setPet({ choice, ok })} />}
          <input required maxLength={120} autoComplete="name" placeholder="Your name" aria-label="Name" value={v.name} onChange={set("name")} className={inputClass} />
          <input required type="email" autoComplete="email" placeholder="Email" aria-label="Email" value={v.email} onChange={set("email")} className={inputClass} />
          <input type="tel" pattern="[0-9+()\-. ]{5,40}" autoComplete="tel" placeholder={`Phone (for ${w.startDay})`} aria-label="Phone" value={v.phone} onChange={set("phone")} className={inputClass} />
          <SmsOptIn phone={v.phone} checked={smsOk} onChange={setSmsOk} />
          {listPrice > 0 && <DiscountCode host={host} kind="rentals" value={discount} onChange={setDiscount} />}
          {off > 0 && <p className="text-sm text-emerald-700">{discount?.code}: -{money(off)}</p>}
          {giftCards && total > 0 && <GiftCodeField host={host} total={total} gift={gift} onChange={setGift} />}
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={!ready || busy || !pet.ok} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
        {busy ? "One moment…" : ready ? `Continue · ${money(due)}${taxCents ? " incl. tax" : ""}` : `Choose a ${hourly ? "time" : "date"}`}
      </button>
      <p className="text-center text-xs text-slate-400">
        {money(item.price_cents)} per {per(item.rate_unit)}{quantity > 1 ? ` × ${quantity}` : ""} · free cancellation up to {item.cancel_hours} hours before
        {item.deposit_cents > 0 && ` · ${money(item.deposit_cents)} damage deposit, only charged if needed`}
      </p>
    </form>
  );
}
