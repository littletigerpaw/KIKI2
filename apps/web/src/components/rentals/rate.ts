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
