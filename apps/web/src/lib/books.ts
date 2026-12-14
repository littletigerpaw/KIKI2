/** The books (sales, refunds, tax, monthly records) for owners, admins and bookkeepers; see backend app/books.py. */
export interface BookClient {
  business_id: string;
  name: string;
  role: "owner" | "admin" | "bookkeeper";
  last_month: string;
  open_months: number;
  missing_archives: number;
  tax_not_filed: number;
  last_closed: string | null;
}

export interface BookPeriod {
  period: string;
  archived: boolean;
  size_bytes: number | null;
  sha256: string | null;
  lines: number | null;
  built_at: string | null;
  built_by: string | null;
  closed_at: string | null;
  closed_by: string | null;
  tax_filed_at: string | null;
  tax_filed_ref: string | null;
  notes: string;
}

export interface BookTotals { gross: number; refunds: number; net: number; tax: number; tips: number; discounts: number; fees_and_shipping: number; gift_cards_sold: number; paid_with_gift_cards: number; count: number }
export interface BookSummary {
  business: string;
  start: string;
  end: string;
  currency: string;
  timezone: string;
  tax_label: string;
  tax_rate: string;
  totals: BookTotals;
  sources: { source: string; label: string; count: number; gross: number; refunds: number; net: number; tax: number; tips: number }[];
  payment_methods: { method: string; net: number }[];
  gift_card_balance_change: number;
}

export const monthName = (period: string) => {
  const [y, m] = period.split("-").map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
};

export const fileSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : bytes < 1024 ** 3 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(2)} GB`;
