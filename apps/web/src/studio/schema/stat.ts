/**
 * The Numbers block's figure: typed as one piece ("$1,200+", "4.9★", "98%", "10k+"), kept as its parts (what goes
 * before, the number, decimals, what goes after), and written back in a language's own way ("1,200" or "1.200").
 */
import type { DesignNode } from "./schema";

type StatNode = Extract<DesignNode, { type: "stat" }>;
export type StatParts = Pick<StatNode["props"], "value" | "decimals" | "prefix" | "suffix">;

/** "$1,200+" → { prefix "$", value 1200, decimals 0, suffix "+" }; nothing if there's no number in it. */
export function parseStat(text: string): StatParts | undefined {
  const m = /^(.*?)(-?\d(?:[\d,]|[  ](?=\d))*(?:\.\d+)?|-?\.\d+)([^]*)$/.exec(text.trim());
  if (!m) return undefined;
  const digits = m[2]!.replace(/[,  ]/g, "");
  const value = Number(digits);
  if (!Number.isFinite(value) || Math.abs(value) > 1e12) return undefined;
  const decimals = Math.min(2, (digits.split(".")[1] ?? "").length);
  const prefix = m[1]!.slice(0, 12), suffix = m[3]!.slice(0, 16);
  return { value: Number(value.toFixed(decimals)), decimals, prefix: prefix || undefined, suffix: suffix || undefined };
}

/** The number alone, in a language's way of writing numbers. */
export function formatStatNumber(value: number, decimals: number, lang = "en"): string {
  try {
    return new Intl.NumberFormat(lang, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
  } catch {
    return value.toFixed(decimals);
  }
}

/** The whole figure as shown: "$1,200+". */
export const statText = (p: StatParts, lang?: string) => `${p.prefix ?? ""}${formatStatNumber(p.value, p.decimals, lang)}${p.suffix ?? ""}`;

/** Counting up only makes sense for a plain number ("24/7" or "1-2" would count to the wrong thing). */
export const canCount = (p: StatParts) => !/\d/.test(`${p.prefix ?? ""}${p.suffix ?? ""}`);
