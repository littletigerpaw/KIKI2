"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { shopApi } from "@/lib/shop-api";
import { toCents } from "@/lib/money";

interface PublicSettings { enabled: boolean; intro: string; min_guests: number; max_guests: number; earliest: string; occasions: Record<string, string> }

function useSettings(host: string) {
  const [s, setS] = useState<PublicSettings | null>();
  useEffect(() => {
    shopApi<PublicSettings>(host, "/venue-hire").then(setS).catch(() => setS(null));
  }, [host]);
  return s;
}

/** On the events page: a way into the private event form, when the venue takes requests. */
export function VenueHireBanner({ host, base }: { host: string; base: string }) {
  const s = useSettings(host);
  if (!s?.enabled) return null;
  return (
    <Link href={`${base}/private-events`} className="mb-6 flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-5 py-4 ring-1 ring-slate-200 hover:ring-slate-300">
      <span>
        <span className="block font-semibold text-slate-900">Planning a private event?</span>
        <span className="block text-sm text-slate-600">Book the venue for a birthday, company party or celebration.</span>
      </span>
      <span className="shrink-0 font-semibold text-[var(--store)]">Ask for a quote →</span>
    </Link>
  );
}

/** The store's private event request form. */
export function VenueHireForm({ host, base }: { host: string; base: string }) {
  const s = useSettings(host);
  const [v, setV] = useState({ name: "", email: "", phone: "", company: "", occasion: "birthday", event_date: "", start_time: "", hours: "", guests: "", budget: "", message: "" });
  const [done, setDone] = useState<number>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (s === undefined) return <Loading />;
  if (!s?.enabled) return <p className="py-16 text-center text-slate-500">This venue isn&apos;t taking private event requests online. Please get in touch directly.</p>;
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const budget = v.budget.trim() ? toCents(v.budget) : null;
    if (v.budget.trim() && budget === null) return setError("Check the budget (a number, like 1500)");
    setBusy(true);
    setError(undefined);
    try {
      const r = await shopApi<{ number: number }>(host, "/venue-hire", { method: "POST", body: JSON.stringify({
        name: v.name, email: v.email, phone: v.phone || null, company: v.company || null, occasion: v.occasion, event_date: v.event_date,
        start_time: v.start_time || null, hours: v.hours || null, guests: Number(v.guests), budget_cents: budget, message: v.message }) });
      setDone(r.number);
    } catch (ex) {
      setError((ex as Error).message);
    }
    setBusy(false);
  }

  if (done) {
    return (
      <div className="mx-auto max-w-md px-6 py-20 text-center">
        <p className="text-4xl" aria-hidden>🎉</p>
        <h1 className="mt-4 text-xl font-semibold text-slate-900">Thanks, we got your request</h1>
        <p className="mt-2 text-slate-600">We&apos;ll check the date and email you a quote, usually within a day or two.</p>
        <Link href={`${base}/events`} className="mt-6 inline-block font-semibold text-[var(--store)]">See our events</Link>
      </div>
    );
  }
  const label = "block text-sm font-medium text-slate-700";
  return (
    <div className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-2xl font-semibold text-slate-900">Private events</h1>
      <p className="mt-2 text-slate-600">{s.intro}</p>
      <form onSubmit={submit} className="mt-8 grid gap-4 sm:grid-cols-2">
        <label className={label}>Your name<input required value={v.name} onChange={set("name")} className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>Email<input required type="email" value={v.email} onChange={set("email")} className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>Phone<input value={v.phone} onChange={set("phone")} className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>Company (if any)<input value={v.company} onChange={set("company")} className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>What&apos;s the occasion?
          <select value={v.occasion} onChange={set("occasion")} className={`mt-1 ${inputClass}`}>
            {Object.entries(s.occasions).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className={label}>Guests<input required type="number" min={s.min_guests} max={s.max_guests} value={v.guests} onChange={set("guests")}
          placeholder={`${s.min_guests}–${s.max_guests}`} className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>Date<input required type="date" min={s.earliest} value={v.event_date} onChange={set("event_date")} className={`mt-1 ${inputClass}`} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className={label}>Start<input type="time" value={v.start_time} onChange={set("start_time")} className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Hours<input type="number" min={0.5} max={48} step={0.5} value={v.hours} onChange={set("hours")} className={`mt-1 ${inputClass}`} /></label>
        </div>
        <label className={`${label} sm:col-span-2`}>Budget (optional, in $)<input inputMode="decimal" value={v.budget} onChange={set("budget")} placeholder="e.g. 2000" className={`mt-1 ${inputClass}`} /></label>
        <label className={`${label} sm:col-span-2`}>Anything else? (food, drinks, music, set-up…)<textarea rows={4} maxLength={3000} value={v.message} onChange={set("message")} className={`mt-1 ${inputClass}`} /></label>
        <div className="sm:col-span-2">
          <button type="submit" disabled={busy} className="rounded-lg bg-[var(--store)] px-6 py-2.5 font-semibold text-white disabled:opacity-50">{busy ? "Sending…" : "Ask for a quote"}</button>
          <ErrorNote>{error}</ErrorNote>
        </div>
      </form>
    </div>
  );
}
