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
