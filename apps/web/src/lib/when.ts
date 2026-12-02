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
