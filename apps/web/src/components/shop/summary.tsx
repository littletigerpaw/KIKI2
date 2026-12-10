import { money } from "@/lib/money";
import type { Quote } from "@/lib/types";

export function Summary({ quote }: { quote: Quote }) {
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between">
        <dt className="text-slate-600">Subtotal</dt>
        <dd className="font-medium">{money(quote.subtotal_cents)}</dd>
      </div>
      {quote.discount_cents > 0 && (
        <div className="flex justify-between text-green-700">
          <dt>Discount ({quote.discount_code})</dt>
          <dd>−{money(quote.discount_cents)}</dd>
        </div>
      )}
      {quote.delivery_options && quote.delivery_options.length > 0 && quote.shipping_cents !== undefined && (
        <div className="flex justify-between">
          <dt className="text-slate-600">{quote.shipping_cents > 0 ? "Shipping" : "Shipping / pickup"}</dt>
          <dd className="font-medium">{quote.shipping_cents > 0 ? money(quote.shipping_cents) : "Free"}</dd>
        </div>
      )}
      {(quote.tax_cents ?? 0) > 0 && (
        <div className="flex justify-between">
          <dt className="text-slate-600">{quote.tax_label ?? "Sales tax"}</dt>
          <dd className="font-medium">{money(quote.tax_cents ?? 0)}</dd>
        </div>
      )}
      <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-semibold">
        <dt>Total</dt>
        <dd>{money(quote.total_cents)}</dd>
      </div>
    </dl>
  );
}
