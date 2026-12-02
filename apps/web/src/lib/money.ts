// Prices are whole cents everywhere; these turn them into "$12.50" and back.
const formatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const money = (cents: number) => formatter.format(cents / 100);

/** "12.5" → 1250. Returns null for anything that isn't a valid price. */
export function toCents(text: string): number | null {
  const clean = text.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(parseFloat(clean) * 100);
}

export const toDollars = (cents: number) => (cents / 100).toFixed(2);
