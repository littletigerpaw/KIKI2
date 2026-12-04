"use client";

import { SmsOptIn } from "@/components/reminders/sms-opt-in";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { StoreContext } from "@/components/store-shell";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Booking, Customer, Slot } from "@/lib/types";
import { calendarDay, dayIn, timeIn } from "@/lib/when";

interface Info {
  service_id: string;
  max_party: number;
  duration_minutes: number;
  timezone: string;
}

export function ReserveFlow({ business, host, base }: StoreContext) {
  const customer = useCustomerEmail(host);
  const [info, setInfo] = useState<Info>();
  const [days, setDays] = useState<string[]>();
  const [party, setParty] = useState(2);
  const [day, setDay] = useState<string>();
  const [slots, setSlots] = useState<Slot[]>();
  const [time, setTime] = useState<string>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [smsOk, setSmsOk] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [booked, setBooked] = useState<Booking>();

  useEffect(() => {
    shopApi<Info>(host, "/reservations").then(
      (i) => {
        setInfo(i);
        setParty(Math.min(2, i.max_party));
        return shopApi<{ days: string[] }>(host, `/services/${i.service_id}/days`).then((r) => {
          setDays(r.days);
          setDay(r.days[0]);
        });
      },
      (e: Error) => setError(e.message),
    );
  }, [host]);

  useEffect(() => {
    if (!info || !day) return;
    let cancelled = false;
    shopApi<{ slots: Slot[] }>(host, `/services/${info.service_id}/availability?date=${day}`).then((r) => !cancelled && setSlots(r.slots), () => {});
    return () => {
      cancelled = true;
    };
  }, [host, info, day]);

  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then((c) => {
      setName((n) => n || c.display_name);
      setEmail((e) => e || c.email);
    }, () => {});
  }, [customer, host]);

  if (error && !info) return <div className="mx-auto max-w-xl px-6 py-24 text-center text-slate-500">{error}</div>;
  if (!info || !days) return <Loading />;
  const tz = info.timezone;
  const fits = (slots ?? []).filter((s) => (s.seats_left ?? 0) >= party);

  async function reserve(e: FormEvent) {
    e.preventDefault();
    if (!time || !info) return;
    setBusy(true);
    setError(undefined);
    try {
      setBooked(
        await shopApi<Booking>(host, "/bookings", {
          method: "POST",
          customer,
          body: JSON.stringify({ service_id: info.service_id, start: time, party_size: party, name, email, phone: phone.trim() || null, notes: notes.trim() || null, sms_ok: smsOk }),
        }),
      );
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      setTime(undefined);
      if (day) shopApi<{ slots: Slot[] }>(host, `/services/${info.service_id}/availability?date=${day}`).then((r) => setSlots(r.slots), () => {});
    }
  }

  if (booked) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700">✓</div>
        <h1 className="mt-6 text-3xl font-bold text-slate-900">Table reserved!</h1>
        <p className="mt-2 text-slate-600">
          Table for {booked.party_size} at {business.name}
          <br />
          <span className="font-semibold text-slate-900">{dayIn(booked.starts_at, tz)} at {timeIn(booked.starts_at, tz)}</span>
        </p>
        <p className="mt-4 text-sm text-slate-500">A confirmation is on its way to {booked.email}.</p>
        {customer && <Link href={`${base}/account`} className="mt-8 inline-block text-sm font-semibold text-[var(--store)]">Your reservations</Link>}
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-6 py-12 md:grid-cols-[1fr_320px]">
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Reserve a table</h1>
          <p className="mt-1 text-slate-500">Tables are held for about {Math.round(info.duration_minutes / 15) * 15} minutes.</p>
        </div>
        <section>
          <h2 className="font-semibold text-slate-900">Guests</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {Array.from({ length: info.max_party }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" aria-pressed={party === n} onClick={() => { setParty(n); setTime(undefined); }} className={`size-11 rounded-lg text-sm font-semibold ring-1 ${party === n ? "bg-slate-900 text-white ring-slate-900" : "ring-slate-300 hover:ring-slate-500"}`}>
                {n}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">For more than {info.max_party}, please call us.</p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-900">Day</h2>
          {days.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No tables are open right now.</p>
          ) : (
            <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-7">
              {days.slice(0, 14).map((d) => {
                const [weekday, ...rest] = calendarDay(d).split(" ");
                return (
                  <button key={d} type="button" aria-pressed={day === d} onClick={() => { setDay(d); setTime(undefined); setSlots(undefined); }} className={`rounded-lg px-2 py-2 text-center text-sm ring-1 ${day === d ? "bg-[var(--store)] text-white ring-transparent" : "ring-slate-200 hover:ring-slate-400"}`}>
                    <span className="block text-xs opacity-80">{weekday.replace(",", "")}</span>
                    <span className="block font-semibold">{rest.join(" ")}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
        {day && (
          <section>
            <h2 className="font-semibold text-slate-900">Time</h2>
            {!slots ? (
              <Loading />
            ) : fits.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No tables for {party} this day. Try another day.</p>
            ) : (
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {fits.map((s) => (
                  <button key={s.start} type="button" aria-pressed={time === s.start} onClick={() => setTime(s.start)} className={`rounded-lg py-2.5 text-sm font-medium ring-1 ${time === s.start ? "bg-slate-900 text-white ring-slate-900" : "ring-slate-300 hover:ring-slate-500"}`}>
                    {timeIn(s.start, tz)}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
      <aside className="h-fit rounded-xl bg-slate-50 p-6">
        {!time ? (
          <p className="text-sm text-slate-500">Choose guests, a day and a time.</p>
        ) : (
          <form onSubmit={reserve} className="space-y-4">
            <p className="font-semibold text-slate-900">
              Table for {party}
              <span className="block text-sm font-normal text-slate-600">{dayIn(time, tz)} at {timeIn(time, tz)}</span>
            </p>
            <label className="block text-sm font-medium text-slate-700">Name<input required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
            <label className="block text-sm font-medium text-slate-700">Email<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
            <label className="block text-sm font-medium text-slate-700">Phone (optional)<input type="tel" pattern="[0-9+()\-. ]{5,40}" value={phone} onChange={(e) => setPhone(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
            <SmsOptIn phone={phone} checked={smsOk} onChange={setSmsOk} />
            <label className="block text-sm font-medium text-slate-700">Occasion or requests (optional)<input maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Birthday, high chair, window seat…" className={`mt-1 ${inputClass}`} /></label>
            <ErrorNote>{error}</ErrorNote>
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">{busy ? "Reserving…" : "Reserve"}</button>
          </form>
        )}
      </aside>
    </div>
  );
}
