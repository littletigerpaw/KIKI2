import { money } from "@/lib/money";
import type { Doc } from "@/lib/types";

const day = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) : "");
const METHOD: Record<string, string> = { card: "Card", cash: "Cash", check: "Check", transfer: "Bank transfer", other: "Other", deposit: "Deposit" };

/** The quote or invoice itself, as the customer sees it (and prints it). */
export function DocView({ doc, businessName }: { doc: Doc; businessName: string }) {
  const balance = doc.total_cents - doc.paid_cents;
  return (
    <article className="rounded-2xl bg-white p-8 ring-1 ring-slate-200 print:p-0 print:ring-0">
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="text-2xl font-bold text-slate-900">{businessName}</p>
          {doc.title && <p className="mt-1 text-slate-600">{doc.title}</p>}
        </div>
        <div className="text-right text-sm">
          <p className="text-lg font-bold tracking-wide text-slate-900 uppercase">{doc.kind === "quote" ? "Quote" : "Invoice"}</p>
          <p className="font-mono text-slate-600">{doc.label}</p>
          <p className="text-slate-500">Issued {day(doc.sent_at ?? doc.created_at)}</p>
          {doc.kind === "quote" && doc.valid_until && <p className="text-slate-500">Valid until {day(doc.valid_until)}</p>}
          {doc.kind === "invoice" && doc.due_date && <p className="text-slate-500">Due {day(doc.due_date)}</p>}
        </div>
      </header>
      <section className="mt-8 text-sm">
        <p className="text-xs font-semibold text-slate-500 uppercase">For</p>
        <p className="font-semibold text-slate-900">{doc.customer_name}</p>
        <p className="text-slate-600">{doc.customer_email}{doc.customer_phone ? ` · ${doc.customer_phone}` : ""}</p>
        {doc.customer_address && <p className="text-slate-600">{doc.customer_address}</p>}
      </section>
      <table className="mt-8 w-full text-sm">
        <thead className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
          <tr><th className="py-2 font-semibold">Description</th><th className="w-20 text-right font-semibold">Qty</th><th className="w-28 text-right font-semibold">Price</th><th className="w-28 text-right font-semibold">Amount</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {doc.lines.map((l, i) => (
            <tr key={i}>
              <td className="py-2.5 pr-4 text-slate-800">{l.description}</td>
              <td className="text-right text-slate-600">{Number(l.quantity)}</td>
              <td className="text-right text-slate-600">{money(l.unit_cents)}</td>
              <td className="text-right font-medium text-slate-900">{money(Math.round(Number(l.quantity) * l.unit_cents))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-6 ml-auto max-w-xs space-y-1 text-sm">
        <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd>{money(doc.subtotal_cents)}</dd></div>
        {doc.discount_cents > 0 && <div className="flex justify-between"><dt className="text-slate-500">Discount</dt><dd>−{money(doc.discount_cents)}</dd></div>}
        {doc.tax_cents > 0 && <div className="flex justify-between"><dt className="text-slate-500">Tax ({Number(doc.tax_percent)}%)</dt><dd>{money(doc.tax_cents)}</dd></div>}
        <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold"><dt>Total</dt><dd>{money(doc.total_cents)}</dd></div>
        {doc.kind === "quote" && doc.deposit_percent > 0 && <div className="flex justify-between text-slate-600"><dt>Deposit to accept ({doc.deposit_percent}%)</dt><dd>{money(doc.deposit_cents)}</dd></div>}
        {doc.payments.map((p, i) => (
          <div key={i} className="flex justify-between text-green-700"><dt>{METHOD[p.method] ?? p.method} payment, {day(p.created_at)}</dt><dd>−{money(p.amount_cents)}</dd></div>
        ))}
        {doc.kind === "invoice" && doc.paid_cents > 0 && <div className="flex justify-between border-t border-slate-200 pt-2 font-bold"><dt>Balance due</dt><dd>{money(Math.max(balance, 0))}</dd></div>}
      </dl>
      {doc.notes && <section className="mt-8 text-sm"><p className="text-xs font-semibold text-slate-500 uppercase">Notes & terms</p><p className="mt-1 whitespace-pre-line text-slate-700">{doc.notes}</p></section>}
      {doc.signed_name && <p className="mt-8 text-sm text-slate-600">Accepted by <span className="font-semibold italic">{doc.signed_name}</span> on {day(doc.accepted_at)}</p>}
    </article>
  );
}
