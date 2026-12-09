// Dates and times shown in a business's own time zone (bookings happen there).

export const timeIn = (iso: string, timeZone: string) =>
  new Date(iso).toLocaleTimeString(undefined, { timeZone, hour: "numeric", minute: "2-digit" });

export const dayIn = (iso: string, timeZone: string, style: "short" | "long" = "long") =>
  new Date(iso).toLocaleDateString(undefined, {
    timeZone,
    weekday: style,
    month: style === "long" ? "long" : "short",
    day: "numeric",
  });

/** A calendar date ("2026-12-05") as "Fri, Dec 5" without time zone shifts. */
export const calendarDay = (ymd: string, style: "short" | "long" = "short") =>
  new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { weekday: style, month: style === "long" ? "long" : "short", day: "numeric" });

export const duration = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;

/** 120 → "2 hours", 4320 → "3 days", 90 → "1 h 30 min". */
export function tripLength(minutes: number) {
  if (minutes >= 1440 && minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? "day" : "days"}`;
  if (minutes >= 60 && minutes % 60 === 0) return `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;
  return duration(minutes);
}

/** A wall-clock time in a time zone as an exact instant: ("2026-12-24", "09:00", "America/Chicago")
 *  -> "2026-12-24T15:00:00.000Z". Works out the zone's offset on that day (so daylight saving is right). */
export function zonedTime(day: string, time: string, timeZone: string): string {
  const guess = new Date(`${day}T${time}:00Z`);
  const there = new Date(guess.toLocaleString("en-US", { timeZone }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (there.getTime() - utc.getTime())).toISOString();
}
