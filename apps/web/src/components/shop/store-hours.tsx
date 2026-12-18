"use client";

import { useSyncExternalStore } from "react";
import type { PublicBusiness } from "@/lib/types";

type Period = PublicBusiness["hours"][number];

const SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** "17:30" → "5:30pm", "09:00" → "9am". */
function clock(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

/** Days with the same hours grouped, with the weekdays each group covers (0 = Monday). */
export function groupDays(hours: Period[]): { days: string; text: string; from: number; to: number }[] {
  const text = SHORT.map((_, d) => {
    const day = hours.filter((h) => h.weekday === d).sort((a, b) => a.opens.localeCompare(b.opens));
    return day.length ? day.map((h) => `${clock(h.opens)} – ${clock(h.closes)}`).join(", ") : "Closed";
  });
  const out: { days: string; text: string; from: number; to: number }[] = [];
  let start = 0;
  for (let d = 1; d <= 7; d++) {
    if (d === 7 || text[d] !== text[start]) {
      out.push({ days: d - 1 === start ? SHORT[start]! : `${SHORT[start]} – ${SHORT[d - 1]}`, text: text[start]!, from: start, to: d - 1 });
      start = d;
    }
  }
  return out;
}

/** Days with the same hours grouped: [["Mon – Fri", "9am – 5pm"], ["Sun", "Closed"]]. */
export function groupHours(hours: Period[]): [string, string][] {
  const text = SHORT.map((_, d) => {
    const day = hours.filter((h) => h.weekday === d).sort((a, b) => a.opens.localeCompare(b.opens));
    return day.length ? day.map((h) => `${clock(h.opens)} – ${clock(h.closes)}`).join(", ") : "Closed";
  });
  const out: [string, string][] = [];
  let start = 0;
  for (let d = 1; d <= 7; d++) {
    if (d === 7 || text[d] !== text[start]) {
      out.push([d - 1 === start ? SHORT[start] : `${SHORT[start]} – ${SHORT[d - 1]}`, text[start]]);
      start = d;
    }
  }
  return out;
}

// The current minute, ticking; null while rendering on the server (so the badge only shows in the browser).
const subscribe = (tick: () => void) => {
  const id = setInterval(tick, 30_000);
  return () => clearInterval(id);
};
const useMinute = () => useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 60_000), () => null);

function localNow(timeZone: string, at: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", year: "numeric", month: "2-digit", day: "2-digit", hourCycle: "h23" })
      .formatToParts(at).map((p) => [p.type, p.value]),
  );
  return { weekday: WEEKDAY[parts.weekday], time: `${parts.hour}:${parts.minute}`, day: `${parts.year}-${parts.month}-${parts.day}` };
}

const overnight = (h: Period) => h.closes <= h.opens; // e.g. 9pm to 2am

/** "Open now · until 5pm" or "Closed · opens Tue 9am". */
export function openState(business: PublicBusiness, minute: number): { open: boolean; text: string } {
  const at = new Date(minute * 60_000);
  const now = localNow(business.timezone, at);
  const yesterday = localNow(business.timezone, new Date(at.getTime() - 86_400_000)).day;
  const closedToday = business.closures.some((c) => c.day === now.day);
  const closedYesterday = business.closures.some((c) => c.day === yesterday);
  // Last night's hours that run past midnight.
  const lastNight = closedYesterday ? undefined
    : business.hours.find((h) => h.weekday === (now.weekday + 6) % 7 && overnight(h) && now.time < h.closes);
  if (lastNight) return { open: true, text: `Open now · until ${clock(lastNight.closes)}` };
  const today = business.hours.filter((h) => h.weekday === now.weekday).sort((a, b) => a.opens.localeCompare(b.opens));
  const current = closedToday ? undefined : today.find((h) => h.opens <= now.time && (overnight(h) || now.time < h.closes));
  if (current) return { open: true, text: `Open now · until ${clock(current.closes)}` };
  const later = closedToday ? undefined : today.find((h) => h.opens > now.time);
  if (later) return { open: false, text: `Closed · opens ${clock(later.opens)}` };
  for (let i = 1; i <= 7; i++) {
    const wd = (now.weekday + i) % 7;
    const first = business.hours.filter((h) => h.weekday === wd).sort((a, b) => a.opens.localeCompare(b.opens))[0];
    if (first) return { open: false, text: `Closed · opens ${i === 1 ? "tomorrow" : SHORT[wd]} ${clock(first.opens)}` };
  }
  return { open: false, text: "Closed" };
}

/** Open/closed badge on its own (e.g. in the header). */
export function OpenBadge({ business }: { business: PublicBusiness }) {
  const minute = useMinute();
  if (minute === null || business.hours.length === 0) return null;
  const state = openState(business, minute);
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${state.open ? "text-emerald-700" : "text-slate-500"}`}>
      <span className={`size-1.5 rounded-full ${state.open ? "bg-emerald-500" : "bg-slate-400"}`} />
      {state.text}
    </span>
  );
}

const fmtDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

const SOCIAL_NAMES: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", x: "X", youtube: "YouTube" };

/** The footer's Contact column: address (opens maps), phone, email and social links. */
function Contact({ business }: { business: PublicBusiness }) {
  const c = business.contact;
  const a = c.address;
  const socials = Object.entries(c.socials);
  if (!a && !c.phone && !c.email && socials.length === 0) return null;
  const oneLine = a ? [a.line1, a.line2, a.city, [a.region, a.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  return (
    <div>
      <p className="font-semibold text-slate-900">Contact</p>
      <ul className="mt-2 space-y-1.5 text-slate-600">
        {a && (
          <li>
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${business.name}, ${oneLine}`)}`} target="_blank" rel="noreferrer" className="hover:text-slate-900">
              {a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}{a.region ? `, ${a.region}` : ""} {a.postal_code}
            </a>
          </li>
        )}
        {c.phone && <li><a href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`} className="hover:text-slate-900">{c.phone}</a></li>}
        {c.email && <li><a href={`mailto:${c.email}`} className="hover:text-slate-900">{c.email}</a></li>}
      </ul>
      {socials.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm">
          {socials.map(([k, url]) => (
            <li key={k}><a href={url} target="_blank" rel="noreferrer me" className="font-medium text-[var(--store)] hover:underline">{SOCIAL_NAMES[k] ?? k}</a></li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The footer's info: contact details, grouped opening hours, closed days coming up, and any separate hours. */
export function StoreHours({ business }: { business: PublicBusiness }) {
  const c = business.contact;
  const hasContact = !!(c.address || c.phone || c.email || Object.keys(c.socials).length);
  if (business.hours.length === 0 && business.own_hours.length === 0 && !hasContact) return null;
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-6 pt-8 pb-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <Contact business={business} />
      {business.hours.length > 0 && (
        <div>
          <p className="font-semibold text-slate-900">Hours</p>
          <div className="mt-1"><OpenBadge business={business} /></div>
          <HoursList hours={business.hours} />
        </div>
      )}
      {business.own_hours.map((o) => (
        <div key={o.label}>
          <p className="font-semibold text-slate-900">{o.label}</p>
          <HoursList hours={o.hours} />
        </div>
      ))}
      {business.closures.length > 0 && (
        <div>
          <p className="font-semibold text-slate-900">Closed days</p>
          <ul className="mt-2 space-y-1 text-slate-600">
            {business.closures.map((c) => (
              <li key={c.day}>{fmtDay(c.day)}{c.reason ? <span className="text-slate-400"> · {c.reason}</span> : null}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function HoursList({ hours }: { hours: Period[] }) {
  return (
    <dl className="mt-2 space-y-1 text-slate-600">
      {groupHours(hours).map(([days, text]) => (
        <div key={days} className="flex gap-4">
          <dt className="w-24 shrink-0 text-slate-500">{days}</dt>
          <dd className={text === "Closed" ? "text-slate-400" : ""}>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * KIKI Studio's live Opening hours block: the business's hours from its dashboard (grouped, today's row marked in
 * the business's time zone), an Open now badge, any separate hours (a kitchen, a pool) and closed days coming up.
 * Change the hours in KIKI and every page that shows this block follows.
 */
export function HoursSection({ business, title, closures = true }: { business: PublicBusiness; title?: string; closures?: boolean }) {
  const minute = useMinute();
  if (business.hours.length === 0 && business.own_hours.length === 0) return null;
  const today = minute === null ? null : localNow(business.timezone, new Date(minute * 60_000)).weekday;
  const card = "rounded-2xl bg-white p-6 ring-1 ring-slate-200";
  const list = (hours: Period[]) => (
    <dl className="space-y-1">
      {groupDays(hours).map((g) => {
        const now = today !== null && today >= g.from && today <= g.to;
        return (
          <div key={g.days} className={`flex justify-between gap-4 rounded-lg px-3 py-2 ${now ? "bg-[color-mix(in_srgb,var(--store)_10%,white)] font-semibold text-slate-900" : "text-slate-600"}`}
            aria-current={now ? "date" : undefined}>
            <dt>{g.days}{now && <span className="sr-only"> (today)</span>}</dt>
            <dd className={g.text === "Closed" && !now ? "text-slate-400" : ""}>{g.text}</dd>
          </div>
        );
      })}
    </dl>
  );
  return (
    <section className="py-16">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">{title || "Opening hours"}</h2>
          {business.hours.length > 0 && <OpenBadge business={business} />}
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          {business.hours.length > 0 && <div className={card}>{list(business.hours)}</div>}
          {business.own_hours.map((o) => (
            <div key={o.label} className={card}>
              <p className="mb-2 px-3 font-semibold text-slate-900">{o.label}</p>
              {list(o.hours)}
            </div>
          ))}
          {closures && business.closures.length > 0 && (
            <div className={card}>
              <p className="mb-2 px-3 font-semibold text-slate-900">Closed days coming up</p>
              <ul className="space-y-1 px-3 text-slate-600">
                {business.closures.map((c) => (
                  <li key={c.day}>{fmtDay(c.day)}{c.reason ? <span className="text-slate-400"> · {c.reason}</span> : null}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * KIKI Studio's live Contact details block: the business's address (with directions), phone and email (tap to call or
 * write), social links and, if it likes, its opening hours with Open now. All from the dashboard, so the site never
 * shows an old number.
 */
export function ContactSection({ business, title, hours = true }: { business: PublicBusiness; title?: string; hours?: boolean }) {
  const c = business.contact;
  const a = c.address;
  const socials = Object.entries(c.socials);
  const showHours = hours && business.hours.length > 0;
  if (!a && !c.phone && !c.email && socials.length === 0 && !showHours) return null;
  const oneLine = a ? [a.line1, a.line2, a.city, [a.region, a.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  const btn = "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold";
  return (
    <section className="py-16">
      <div className="mx-auto max-w-6xl px-6">
        <h2 className="mb-6 text-2xl font-bold tracking-tight text-slate-900">{title || "Visit us"}</h2>
        <div className={`grid gap-6 ${showHours ? "md:grid-cols-2" : ""}`}>
          <div className="space-y-5 rounded-2xl bg-white p-6 ring-1 ring-slate-200">
            {a && (
              <div>
                <p className="text-sm font-semibold text-slate-500">Address</p>
                <address className="mt-1 text-lg leading-snug text-slate-900 not-italic">
                  {a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}{a.region ? `, ${a.region}` : ""} {a.postal_code}
                </address>
                <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${business.name}, ${oneLine}`)}`} target="_blank" rel="noopener"
                  className="mt-2 inline-block text-sm font-semibold text-[var(--store)] hover:underline">Get directions ↗</a>
              </div>
            )}
            {(c.phone || c.email) && (
              <div className="flex flex-wrap gap-2">
                {c.phone && <a href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`} className={`${btn} bg-[var(--store)] text-white hover:opacity-90`}>📞 {c.phone}</a>}
                {c.email && <a href={`mailto:${c.email}`} className={`${btn} bg-white text-slate-800 ring-1 ring-slate-300 hover:ring-slate-500`}>✉ {c.email}</a>}
              </div>
            )}
            {socials.length > 0 && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {socials.map(([k, url]) => (
                  <li key={k}><a href={url} target="_blank" rel="noreferrer me" className="font-semibold text-[var(--store)] hover:underline">{SOCIAL_NAMES[k] ?? k}</a></li>
                ))}
              </ul>
            )}
          </div>
          {showHours && (
            <div className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 px-3">
                <p className="font-semibold text-slate-900">Opening hours</p>
                <OpenBadge business={business} />
              </div>
              <HoursList hours={business.hours} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
