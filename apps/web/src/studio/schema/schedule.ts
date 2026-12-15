/**
 * Scheduled blocks: a block shown only between two dates, on some days of the week and/or between two times of day,
 * in the business's time zone (a holiday-hours notice, a weekend special, a happy-hour banner). The live site
 * decides in the visitor's browser (SCHEDULE_SCRIPT in the renderer, the same rules as isShowing), so a published
 * page switches by itself with no republishing.
 */
import type { DesignDocument, Style } from "./schema";

export type Schedule = NonNullable<Style["show"]>;

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** The date ("2026-12-24"), time ("16:30") and weekday (0 = Sunday) it is now in a time zone. */
export function clockIn(tz: string | undefined, now: Date): { date: string; time: string; day: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(now);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour").replace(/^24$/, "00")}:${get("minute")}`, day: WEEKDAYS.indexOf(get("weekday") as (typeof WEEKDAYS)[number]) };
}

/** Whether a scheduled block shows at this moment. A daily window that ends before it starts runs past midnight. */
export function isShowing(show: Schedule | undefined, now: Date = new Date()): boolean {
  if (!show) return true;
  const c = clockIn(show.tz, now);
  if (show.from && c.date < show.from) return false;
  if (show.until && c.date > show.until) return false;
  if (show.start && show.end && show.start !== show.end) {
    const overnight = show.end < show.start;
    const inside = overnight ? c.time >= show.start || c.time < show.end : c.time >= show.start && c.time < show.end;
    if (!inside) return false;
    // After midnight in an overnight window, the day it started is the one that counts (Friday 10 pm – 2 am)
    const day = overnight && c.time < show.end ? (c.day + 6) % 7 : c.day;
    if (show.days?.length && !show.days.includes(day)) return false;
    return true;
  }
  if (show.days?.length && !show.days.includes(c.day)) return false;
  return true;
}

export type ScheduleState = "showing" | "hidden-now" | "later" | "ended";

/** Where a schedule stands: showing now, not right now (another day or time), not started yet, or over for good. */
export function scheduleState(show: Schedule, now: Date = new Date()): ScheduleState {
  const c = clockIn(show.tz, now);
  if (show.until && c.date > show.until) return "ended";
  if (show.from && c.date < show.from) return "later";
  return isShowing(show, now) ? "showing" : "hidden-now";
}

/** Whether a schedule says anything (blank fields mean "always"). */
export const hasSchedule = (show: Schedule | undefined): show is Schedule =>
  !!show && !!(show.from || show.until || show.days?.length || (show.start && show.end));

function niceDate(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, day!)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function niceTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${((h! + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h! < 12 ? "am" : "pm"}`;
}

function niceDays(days: number[]): string {
  const set = [...new Set(days)].sort();
  if (set.length === 7) return "every day";
  if (set.join() === "1,2,3,4,5") return "weekdays";
  if (set.join() === "0,6") return "weekends";
  // Runs like Mon–Thu read better than Mon, Tue, Wed, Thu
  const runs: number[][] = [];
  for (const d of set) {
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1] === d - 1) last.push(d);
    else runs.push([d]);
  }
  return runs.map((r) => (r.length > 2 ? `${WEEKDAYS[r[0]!]}–${WEEKDAYS[r[r.length - 1]!]}` : r.map((d) => WEEKDAYS[d]).join(", "))).join(", ");
}

/** The schedule in plain words: "Dec 20, 2026 – Jan 2, 2027 · weekdays · 4 pm–6 pm". */
export function describeSchedule(show: Schedule): string {
  const parts: string[] = [];
  if (show.from && show.until) parts.push(show.from === show.until ? `on ${niceDate(show.from)}` : `${niceDate(show.from)} – ${niceDate(show.until)}`);
  else if (show.from) parts.push(`from ${niceDate(show.from)}`);
  else if (show.until) parts.push(`until ${niceDate(show.until)}`);
  if (show.days?.length) parts.push(niceDays(show.days));
  if (show.start && show.end && show.start !== show.end) parts.push(`${niceTime(show.start)}–${niceTime(show.end)}`);
  return parts.join(" · ") || "always";
}

/** Blocks with a schedule (in this order: those in the design's nodes). */
export function scheduledNodes(doc: DesignDocument): { id: string; show: Schedule }[] {
  return Object.values(doc.nodes).filter((n) => hasSchedule(n.style.show)).map((n) => ({ id: n.id, show: n.style.show! }));
}

/** The time zone this computer is in (a new schedule's zone). */
export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Ready-made schedules for the editor's quick picks. */
export function scheduleIdeas(today: string, tz: string): { label: string; show: Schedule }[] {
  const plus = (n: number) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  return [
    { label: "Next 7 days", show: { from: today, until: plus(6), tz } },
    { label: "Weekends", show: { days: [0, 6], tz } },
    { label: "Weekdays", show: { days: [1, 2, 3, 4, 5], tz } },
    { label: "Happy hour (4–6 pm)", show: { start: "16:00", end: "18:00", tz } },
  ];
}
