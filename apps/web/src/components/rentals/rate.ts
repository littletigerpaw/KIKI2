import { money } from "@/lib/money";

export const UNIT = { hour: ["hour", "hours"], day: ["day", "days"], night: ["night", "nights"] } as const;
export const per = (u: "hour" | "day" | "night") => UNIT[u][0];
export const plural = (u: "hour" | "day" | "night", n: number) => `${n} ${UNIT[u][n === 1 ? 0 : 1]}`;
export const rate = (cents: number, u: "hour" | "day" | "night") => `${money(cents)}/${per(u)}`;
/** "15:00:00" -> "3:00 PM" */
export const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

export type RentalKind = "equipment" | "boarding" | "lodging";

/** The words for a rental, by its kind: gear is picked up and returned; a pet is dropped off and picked up; a room is checked into. */
export function words(kind: RentalKind | undefined, unit: "hour" | "day" | "night") {
  if (kind === "boarding") return { start: "Drop off", end: "Pick up", startDay: "drop-off", out: "Dropped off", back: "Picked up", startTime: "Drop-off from", endTime: "Pick up by" };
  if (kind === "lodging" || (kind !== "equipment" && unit === "night") || (kind === undefined && unit === "night")) {
    return { start: "Check in", end: "Check out", startDay: "check-in", out: "Checked in", back: "Checked out", startTime: "Check in from", endTime: "Check out by" };
  }
  return { start: "Pick up", end: "Return by", startDay: "pickup", out: "Picked up", back: "Returned", startTime: "Pick up from", endTime: "Return by" };
}
