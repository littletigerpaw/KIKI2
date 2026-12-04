import type { ClubMember } from "@/lib/types";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");

/** How a membership stands, in a word or two, with a color. */
export function memberStatus(m: Pick<ClubMember, "status" | "cancel_at_period_end" | "renews_at" | "ended_at">): [string, string] {
  if (m.status === "canceled" || m.status === "unpaid") return [m.ended_at ? `Ended ${day(m.ended_at)}` : "Ended", "bg-slate-100 text-slate-600"];
  if (m.status === "past_due") return ["Payment problem", "bg-red-50 text-red-700"];
  if (m.status === "pending") return ["Finishing sign-up", "bg-slate-100 text-slate-600"];
  if (m.cancel_at_period_end) return [`Ends ${day(m.renews_at)}`, "bg-amber-50 text-amber-800"];
  if (m.status === "test") return ["Active (test)", "bg-green-50 text-green-700"];
  return ["Active", "bg-green-50 text-green-700"];
}

export const per = (interval: string) => (interval === "year" ? "year" : "month");
export { day };
