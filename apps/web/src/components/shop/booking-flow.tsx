"use client";

import { SmsOptIn } from "@/components/reminders/sms-opt-in";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Avatar } from "@/components/bookings/team-profiles";
import { PackChoice, useUsablePacks } from "@/components/packs/store-packs";
import { type ProfileChoice, ProfilePicker } from "@/components/shop/profile-picker";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import { DiscountCode, codeOff, type AppliedCode } from "@/components/shop/discount-code";
import { JoinWaitlist } from "@/components/waitlist/join-waitlist";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Booking, Customer, PublicService, Slot } from "@/lib/types";
import { calendarDay, dayIn, duration, timeIn } from "@/lib/when";

const DAYS_SHOWN = 14;

export function BookingFlow({
  service,
  host,
  base,
  storeName,
  initialStaff,
  packs: packsOn = false,
  initialStart,
}: {
  service: PublicService;
  host: string;
  base: string;
  storeName: string;
  initialStaff?: string;
  packs?: boolean;
  initialStart?: string; // from the Schedule page: open on this class time
}) {
  const customer = useCustomerEmail(host);
  const group = service.capacity > 1;
  const usablePacks = useUsablePacks(host, "service", service.id, packsOn);
  const [packId, setPackId] = useState<string | null>(null);
  const [days, setDays] = useState<string[]>();
  const [timeZone, setTimeZone] = useState<string>();
  const [page, setPage] = useState(0);
  const [day, setDay] = useState<string>();
  const [slots, setSlots] = useState<Slot[]>();
  const [staff, setStaff] = useState<string>(initialStaff ?? "anyone");
  const [slot, setSlot] = useState<Slot>();
  const [full, setFull] = useState<string[]>([]);
  const [waitFor, setWaitFor] = useState<string>();
  const picked = useRef(false);
  const [party, setParty] = useState(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [smsOk, setSmsOk] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [booked, setBooked] = useState<Booking>();
  const [payment, setPayment] = useState<PaymentStart>();
  const [discount, setDiscount] = useState<AppliedCode | null>(null);
  const [addOns, setAddOns] = useState<string[]>([]); // chosen extras: longer and pricier, so times are re-checked
  const isParty = service.included_guests != null; // priced by headcount
  const [guests, setGuests] = useState(service.included_guests ?? 1);
  const extraGuests = isParty ? Math.max(0, guests - service.included_guests!) * (service.extra_guest_cents ?? 0) : 0;
  const [address, setAddress] = useState(""); // we come to you: where
  const [zip, setZip] = useState("");
  const [zipNote, setZipNote] = useState<string | null>(null); // "Sorry, we don't go to 10001 yet"
  const [profile, setProfile] = useState<{ choice: ProfileChoice; ok: boolean; size: string | null }>({ choice: null, ok: true, size: null }); // the pet, vehicle, child...
  const sizeRule = (service.size_options ?? []).find((o) => o.size === profile.size); // priced by the pet's size
  const extras = addOns.map((n) => `&add_ons=${encodeURIComponent(n)}`).join("") + (sizeRule ? `&size=${encodeURIComponent(sizeRule.size)}` : "");
  const chosenAddOns = (service.add_ons ?? []).filter((a) => addOns.includes(a.name));

  useEffect(() => {
    // Back from a bank's approval page: finish the booking that was being paid for.
    const back = resumedPayment();
    if (back) {
      shopApi<Booking>(host, "/bookings", { method: "POST", customer, body: JSON.stringify({ ...JSON.parse(back.saved), payment_intent_id: back.intentId }) })
        .then(setBooked, (e: Error) => setError(e.message));
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    shopApi<{ timezone: string; days: string[] }>(host, `/services/${service.id}/days?_=1${extras}`).then(
      (r) => {
        setTimeZone(r.timezone);
        setDays(r.days);
        // From the Schedule page: open on that class's day.
        const wanted = initialStart ? new Date(initialStart).toLocaleDateString("en-CA", { timeZone: r.timezone }) : undefined;
        const index = wanted ? r.days.indexOf(wanted) : -1;
        setDay(index >= 0 ? r.days[index] : r.days[0]);
        if (index >= 0) setPage(Math.floor(index / DAYS_SHOWN));
      },
      (e: Error) => setError(e.message),
    );
    // Only when the service (or its add-ons) changes; initialStart is read once on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, service.id, extras]);

  useEffect(() => {
    if (!day) return;
    let cancelled = false;
    shopApi<{ slots: Slot[]; full?: string[] }>(host, `/services/${service.id}/availability?date=${day}${extras}`).then(
      (r) => {
        if (cancelled) return;
        setSlots(r.slots);
        setFull(r.full ?? []);
        // From the Schedule page: pick that class time (or its waitlist, if it just filled up).
        if (initialStart && !picked.current) {
          const when = new Date(initialStart).getTime();
          const open = r.slots.find((s) => new Date(s.start).getTime() === when);
          const fullAt = (r.full ?? []).find((f) => new Date(f).getTime() === when);
          if (open || fullAt) picked.current = true;
          if (open) setSlot(open);
          else if (fullAt) setWaitFor(fullAt);
        }
      },
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [host, service.id, day, initialStart, extras]);

  // Signed-in customers: fill in their details.
  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then(
      (c) => {
        setName((n) => n || c.display_name);
        setEmail((e) => e || c.email);
      },
      () => {},
    );
  }, [customer, host]);

  const shown = useMemo(
    () => (slots ?? []).filter((s) => staff === "anyone" || s.staff_ids.includes(staff)),
    [slots, staff],
  );

  const together = !group && (service.staff_needed ?? 1) > 1; // a couples treatment: booked for that many people at once
  const people = group ? party : together ? service.staff_needed! : 1;
  const listPrice = ((sizeRule?.price_cents ?? service.price_cents) + chosenAddOns.reduce((n, a) => n + a.price_cents, 0)) * people + extraGuests;
  const off = packId ? 0 : codeOff(listPrice, discount);
  const fullPrice = listPrice - off;
  const payNow = packId || service.pay_mode === "visit" ? 0 : service.pay_mode === "full" ? fullPrice : Math.min(service.deposit_cents * people, fullPrice);

  function details(paymentIntentId: string | null = null) {
    return JSON.stringify({
      service_id: service.id, start: slot?.start, staff_id: staff === "anyone" ? null : staff, party_size: people, name, email,
      phone: phone.trim() || null, sms_ok: smsOk, notes: notes.trim() || null, pack_id: packId, payment_intent_id: paymentIntentId, discount_code: packId ? null : discount?.code ?? null,
      add_ons: addOns,
      ...(profile.choice ?? {}),
      ...(service.at_customer ? { address: address.trim(), zip: zip.trim() } : {}),
      ...(isParty ? { guests } : {}),
    });
  }

  async function place(body: string) {
    setBooked(await shopApi<Booking>(host, "/bookings", { method: "POST", customer, body }));
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (!slot) return;
    setBusy(true);
    setError(undefined);
    try {
      if (payNow > 0) {
        const p = await shopApi<PaymentStart>(host, "/bookings/pay", { method: "POST", customer, body: details() });
        if (p.required) {
          setPayment(p);
          setBusy(false);
          return;
        }
      }
      await place(details());
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      // Someone may have just taken that time: refresh the times.
      setSlot(undefined);
      if (day) shopApi<{ slots: Slot[] }>(host, `/services/${service.id}/availability?date=${day}${extras}`).then((r) => setSlots(r.slots), () => {});
    }
  }

  if (booked && timeZone) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700">✓</div>
        <h1 className="mt-6 text-3xl font-bold text-slate-900">You&apos;re booked!</h1>
        <p className="mt-2 text-slate-600">
          {booked.service_name}
          {booked.staff_name && ` with ${booked.staff_name}`}
          <br />
          <span className="font-semibold text-slate-900">
            {dayIn(booked.starts_at, timeZone)} at {timeIn(booked.starts_at, timeZone)}
          </span>
        </p>
        {booked.waiver_url && (
          <a href={booked.waiver_url} className="mt-6 block rounded-xl bg-amber-50 px-4 py-3 text-left text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
            <span className="font-semibold">One more step: sign before you arrive ✍️</span>
            <span className="block">It takes about a minute{booked.party_size > 1 ? `; everyone in your group signs the same link` : ""}.</span>
          </a>
        )}
        <p className="mt-4 text-sm text-slate-500">
          A confirmation is on its way to {booked.email}.
          {booked.pack_credits > 0
            ? ` Paid with your class pack (${booked.pack_credits} ${booked.pack_credits === 1 ? "credit" : "credits"}).`
            : booked.paid_cents >= booked.price_cents && booked.paid_cents > 0
              ? ` Paid ${money(booked.paid_cents)}${booked.card_label ? ` (${booked.card_label})` : ""}.`
              : booked.paid_cents > 0
                ? ` Deposit of ${money(booked.paid_cents)} paid; ${money(booked.price_cents - booked.paid_cents)} at your visit.`
                : booked.price_cents > 0 && ` ${money(booked.price_cents)}, paid at your visit.`}
        </p>
        <div className="mt-8 flex justify-center gap-6 text-sm font-semibold">
          <Link href={`${base}/book`} className="text-[var(--store)]">
            Book something else
          </Link>
          {customer && (
            <Link href={`${base}/account`} className="text-slate-600">
              Your bookings
            </Link>
          )}
        </div>
      </div>
    );
  }

  const visibleDays = days?.slice(page * DAYS_SHOWN, (page + 1) * DAYS_SHOWN) ?? [];

  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-6 py-12 md:grid-cols-[1fr_320px]">
      <div className="space-y-8">
        <div>
          <Link href={`${base}/book`} className="text-sm text-slate-500 hover:text-slate-800">
            ← All services
          </Link>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">{service.name}</h1>
          <p className="mt-1 text-slate-500">
            {duration(service.duration_minutes)} · {service.price_cents ? money(service.price_cents) : "Free"}
            {(group || together) && " per person"}{together && ` · for ${service.staff_needed} people side by side`}
          </p>
          {service.description && <p className="mt-3 text-slate-600">{service.description}</p>}
        </div>

        {isParty && (
          <section>
            <h2 className="font-semibold text-slate-900">How many guests?</h2>
            <div className="mt-2 flex items-center gap-3 text-sm">
              <input type="number" min={1} max={service.max_guests ?? undefined} value={guests} onChange={(e) => setGuests(Math.max(1, Number(e.target.value) || 1))}
                aria-label="Guests" className="w-24 rounded-lg border-0 px-3 py-2 ring-1 ring-slate-300" />
              <span className="text-slate-600">
                Includes {service.included_guests}{service.extra_guest_cents ? `, then ${money(service.extra_guest_cents)} each` : ""}{service.max_guests ? ` (up to ${service.max_guests})` : ""}
                {extraGuests > 0 && <b className="text-slate-900"> · +{money(extraGuests)}</b>}
              </span>
            </div>
          </section>
        )}
        {!group && (service.add_ons?.length ?? 0) > 0 && (
          <section>
            <h2 className="font-semibold text-slate-900">Add something extra?</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {service.add_ons!.map((a) => {
                const on = addOns.includes(a.name);
                return (
                  <label key={a.name} className={`flex cursor-pointer items-center gap-3 rounded-lg p-3 text-sm ring-1 ${on ? "ring-2 ring-[var(--store)]" : "ring-slate-200 hover:ring-slate-300"}`}>
                    <input type="checkbox" checked={on} onChange={() => { setAddOns(on ? addOns.filter((n) => n !== a.name) : [...addOns, a.name]); setSlot(undefined); }} />
                    <span className="flex-1 font-medium text-slate-900">{a.name}</span>
                    <span className="text-slate-500">{a.price_cents ? `+${money(a.price_cents)}` : "Free"}{a.minutes ? ` · +${a.minutes} min` : ""}</span>
                  </label>
                );
              })}
            </div>
          </section>
        )}

        <ProfilePicker host={host} customer={customer} onChange={(choice, ok, size) => setProfile({ choice, ok, size })} />
        {(service.size_options?.length ?? 0) > 0 && (
          <p className="-mt-4 text-sm text-slate-600">
            {sizeRule ? `For a ${sizeRule.size.split(" (")[0].toLowerCase()} pet: ${money(sizeRule.price_cents)}${sizeRule.minutes ? `, about ${sizeRule.minutes} min` : ""}.`
              : `Price by size: ${service.size_options!.map((o) => `${o.size.split(" (")[0]} ${money(o.price_cents)}`).join(" · ")}. Pick your pet's size above.`}
          </p>
        )}

        {service.staff.length > 0 && (
          <section>
            <h2 className="font-semibold text-slate-900">Who would you like?</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {[{ id: "anyone", name: "Anyone available", title: "First free team member", photo_url: null }, ...service.staff].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={staff === p.id}
                  onClick={() => {
                    setStaff(p.id);
                    setSlot(undefined);
                  }}
                  className={`flex items-center gap-3 rounded-xl p-3 text-left ring-1 transition ${staff === p.id ? "bg-slate-50 ring-2 ring-[var(--store)]" : "ring-slate-200 hover:ring-slate-400"}`}
                >
                  {p.id === "anyone" ? (
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-lg" aria-hidden>
                      ✦
                    </span>
                  ) : (
                    <Avatar src={p.photo_url} name={p.name} size="size-11" />
                  )}
                  <span className="min-w-0">
                    <span className="block font-medium text-slate-900">{p.name}</span>
                    {p.title && <span className="block truncate text-xs text-slate-500">{p.title}</span>}
                  </span>
                </button>
              ))}
            </div>
            <Link href={`${base}/team`} className="mt-2 inline-block text-xs font-medium text-slate-500 hover:text-slate-800">
              Meet the team →
            </Link>
          </section>
        )}

        <section>
          <h2 className="font-semibold text-slate-900">Day</h2>
          {!days ? (
            error ? <ErrorNote>{error}</ErrorNote> : <Loading />
          ) : days.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No times are open right now. Please check back soon.</p>
          ) : (
            <div className="mt-2 flex items-center gap-2">
              <button type="button" aria-label="Earlier days" disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-lg px-2 py-6 text-slate-500 ring-1 ring-slate-200 disabled:opacity-30">
                ‹
              </button>
              <div className="grid flex-1 grid-cols-4 gap-2 sm:grid-cols-7">
                {visibleDays.map((d) => {
                  const [weekday, ...rest] = calendarDay(d).split(" ");
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={day === d}
                      onClick={() => {
                        setDay(d);
                        setSlot(undefined);
                        setWaitFor(undefined);
                        setSlots(undefined);
                      }}
                      className={`rounded-lg px-2 py-2 text-center text-sm ring-1 ${day === d ? "bg-[var(--store)] text-white ring-transparent" : "ring-slate-200 hover:ring-slate-400"}`}
                    >
                      <span className="block text-xs opacity-80">{weekday.replace(",", "")}</span>
                      <span className="block font-semibold">{rest.join(" ")}</span>
                    </button>
                  );
                })}
              </div>
              <button type="button" aria-label="Later days" disabled={(page + 1) * DAYS_SHOWN >= days.length} onClick={() => setPage(page + 1)} className="rounded-lg px-2 py-6 text-slate-500 ring-1 ring-slate-200 disabled:opacity-30">
                ›
              </button>
            </div>
          )}
        </section>

        {day && timeZone && (
          <section>
            <h2 className="font-semibold text-slate-900">Time</h2>
            {!slots ? (
              <Loading />
            ) : shown.length === 0 && full.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No free times this day{staff !== "anyone" && " with this person"}. Try another day.</p>
            ) : (
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {[...shown.map((s) => ({ s, isFull: false })), ...full.map((start) => ({ s: { start, staff_ids: [], seats_left: 0 } as Slot, isFull: true }))]
                  .sort((a, b) => a.s.start.localeCompare(b.s.start))
                  .map(({ s, isFull }) => isFull ? (
                  <button
                    key={s.start}
                    type="button"
                    aria-pressed={waitFor === s.start}
                    onClick={() => {
                      setSlot(undefined);
                      setWaitFor(s.start);
                    }}
                    className={`rounded-lg border border-dashed px-2 py-2.5 text-sm font-medium text-slate-500 ${waitFor === s.start ? "border-slate-600 bg-slate-100" : "border-slate-300 hover:border-slate-500"}`}
                  >
                    {timeIn(s.start, timeZone)}
                    <span className="block text-xs font-normal">Full · waitlist</span>
                  </button>
                ) : (
                  <button
                    key={s.start}
                    type="button"
                    aria-pressed={slot?.start === s.start}
                    onClick={() => {
                      setWaitFor(undefined);
                      setSlot(s);
                    }}
                    className={`rounded-lg px-2 py-2.5 text-sm font-medium ring-1 ${slot?.start === s.start ? "bg-slate-900 text-white ring-slate-900" : "ring-slate-300 hover:ring-slate-500"}`}
                  >
                    {timeIn(s.start, timeZone)}
                    {s.seats_left !== null && <span className="block text-xs font-normal opacity-70">{s.seats_left} left</span>}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-2 text-xs text-slate-400">Times are in the business&apos;s time zone ({timeZone.replace("_", " ")}).</p>
          </section>
        )}
      </div>

      <aside className="h-fit rounded-xl bg-slate-50 p-6">
        {waitFor && timeZone ? (
          <JoinWaitlist key={waitFor} host={host} target={{ serviceId: service.id, start: waitFor }} maxParty={group ? service.capacity : 1}
            what={`${service.name}, ${dayIn(waitFor, timeZone)} at ${timeIn(waitFor, timeZone)},`} />
        ) : !slot || !timeZone ? (
          <p className="text-sm text-slate-500">Pick a day and time to continue.</p>
        ) : payment ? (
          <div className="space-y-4">
            <div>
              <p className="font-semibold text-slate-900">{service.name}</p>
              <p className="text-sm text-slate-700">{dayIn(slot.start, timeZone)} at {timeIn(slot.start, timeZone)}</p>
              <p className="mt-1 text-sm text-slate-600">{payNow < fullPrice ? `Deposit ${money(payNow)} now, ${money(fullPrice - payNow)} at your visit` : `${money(payNow)} paid now`}</p>
            </div>
            <CardStep start={payment} label={payNow < fullPrice ? "Pay deposit" : "Pay and book"}
              onAuthorized={(id) => place(details(id)).catch((e: Error) => { setPayment(undefined); setError(e.message); })}
              onBack={() => setPayment(undefined)} resume={details()} />
          </div>
        ) : (
          <form onSubmit={(e) => { if (!profile.ok) { e.preventDefault(); setError("Please tell us who or what this booking is for (above)."); return; } confirm(e); }} className="space-y-4">
            <div>
              <p className="text-sm text-slate-500">{storeName}</p>
              <p className="font-semibold text-slate-900">{service.name}</p>
              <p className="text-sm text-slate-700">
                {dayIn(slot.start, timeZone)} at {timeIn(slot.start, timeZone)}
              </p>
            </div>
            {group && (
              <label className="block text-sm font-medium text-slate-700">
                People
                <input
                  type="number"
                  min={1}
                  max={slot.seats_left ?? 1}
                  value={party}
                  onChange={(e) => setParty(Math.max(1, Math.min(Number(e.target.value) || 1, slot.seats_left ?? 1)))}
                  className={`mt-1 ${inputClass}`}
                />
              </label>
            )}
            <label className="block text-sm font-medium text-slate-700">
              Name
              <input required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={`mt-1 ${inputClass}`} />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Email
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`mt-1 ${inputClass}`} />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Phone (optional)
              <input type="tel" autoComplete="tel" pattern="[0-9+()\-. ]{5,40}" value={phone} onChange={(e) => setPhone(e.target.value)} className={`mt-1 ${inputClass}`} />
              <span className="mt-1 block"><SmsOptIn phone={phone} checked={smsOk} onChange={setSmsOk} /></span>
            </label>
            {service.at_customer && (
              <div className="grid grid-cols-[1fr_7rem] gap-2">
                <label className="block text-sm font-medium text-slate-700">
                  Address for the visit
                  <input required maxLength={280} autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, apt, city" className={`mt-1 ${inputClass}`} />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  ZIP
                  <input required inputMode="numeric" maxLength={10} autoComplete="postal-code" value={zip} onChange={(e) => setZip(e.target.value)}
                    onBlur={() => { if (/^\d{5}/.test(zip.trim())) shopApi<{ ok: boolean; message: string | null }>(host, `/service-area?zip=${encodeURIComponent(zip.trim())}`).then((r) => setZipNote(r.ok ? null : r.message), () => {}); }}
                    className={`mt-1 ${inputClass}`} />
                </label>
                {zipNote && <p className="col-span-2 text-sm text-amber-700">{zipNote}</p>}
              </div>
            )}
            <label className="block text-sm font-medium text-slate-700">
              Anything we should know? (optional)
              <textarea rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} className={`mt-1 ${inputClass}`} />
            </label>
            <PackChoice packs={usablePacks} value={packId} onChange={setPackId} needed={group ? party : 1} />
            {!packId && service.price_cents > 0 && <DiscountCode host={host} kind="bookings" value={discount} onChange={setDiscount} />}
            <div className="space-y-1 border-t border-slate-200 pt-3 text-sm">
              {off > 0 && <div className="flex justify-between text-emerald-700"><span>Discount ({discount?.code})</span><span>-{money(off)}</span></div>}
              <div className="flex justify-between font-semibold">
                <span>Total{service.price_cents > 0 && !packId && payNow === 0 && " (pay at your visit)"}</span>
                <span>{packId ? `${people} class pack ${people === 1 ? "credit" : "credits"}` : service.price_cents ? money(fullPrice) : "Free"}</span>
              </div>
              {payNow > 0 && payNow < fullPrice && (
                <>
                  <div className="flex justify-between text-slate-700"><span>Deposit to book now</span><span>{money(payNow)}</span></div>
                  <div className="flex justify-between text-slate-500"><span>At your visit</span><span>{money(fullPrice - payNow)}</span></div>
                </>
              )}
              {payNow > 0 && <p className="text-xs text-slate-500">Cancel in time and it&apos;s refunded. No-shows keep the {payNow < fullPrice ? "deposit" : "payment"}.</p>}
            </div>
            <ErrorNote>{error}</ErrorNote>
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {busy ? "Booking…" : payNow > 0 ? `Continue to pay ${money(payNow)}` : "Confirm booking"}
            </button>
            {!customer && (
              <p className="text-xs text-slate-500">
                <Link href={`${base}/account`} className="font-semibold text-[var(--store)]">
                  Sign in
                </Link>{" "}
                to see and manage your bookings later.
              </p>
            )}
          </form>
        )}
      </aside>
    </div>
  );
}
