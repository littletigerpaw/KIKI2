"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api, downloadFile } from "@/lib/api";
import { fileSize, monthName, type BookClient, type BookPeriod, type BookSummary } from "@/lib/books";
import { confirmAction } from "@/lib/dialog";
import { money } from "@/lib/money";

type Range = { start: string; end: string; label: string };

function monthRange(period: string): Range {
  const [y, m] = period.split("-").map(Number);
  const last = new Date(y!, m!, 0).getDate();
  return { start: `${period}-01`, end: `${period}-${String(last).padStart(2, "0")}`, label: monthName(period) };
}
function quarterRange(period: string): Range {
  const [y, m] = period.split("-").map(Number);
  const q = Math.floor((m! - 1) / 3);
  const end = new Date(y!, q * 3 + 3, 0).getDate();
  return { start: `${y}-${String(q * 3 + 1).padStart(2, "0")}-01`, end: `${y}-${String(q * 3 + 3).padStart(2, "0")}-${end}`, label: `Q${q + 1} ${y}` };
}
const yearRange = (period: string): Range => ({ start: `${period.slice(0, 4)}-01-01`, end: `${period.slice(0, 4)}-12-31`, label: period.slice(0, 4) });

/** One company's books: totals for a period, downloads, and each month's records, closing and tax filing. */
export default function CompanyBooks() {
  const { businessId } = useParams<{ businessId: string }>();
  const base = `/businesses/${businessId}/books`;
  const [client, setClient] = useState<BookClient | null>(null);
  const [periods, setPeriods] = useState<BookPeriod[] | null>(null);
  const [range, setRange] = useState<Range | null>(null);
  const [summary, setSummary] = useState<BookSummary | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [open, setOpen] = useState<string | null>(null);

  const loadPeriods = useCallback(() => api<BookPeriod[]>(`${base}/periods`).then(setPeriods, (e) => setError(e.message)), [base]);
  useEffect(() => {
    api<BookClient[]>("/me/books").then((list) => setClient(list.find((c) => c.business_id === businessId) ?? null), (e) => setError(e.message));
    void loadPeriods();
  }, [businessId, loadPeriods]);
  useEffect(() => { if (periods?.length && !range) setRange(monthRange(periods[0]!.period)); }, [periods, range]);
  useEffect(() => {
    if (!range) return;
    setSummary(null);
    api<BookSummary>(`${base}/summary?start=${range.start}&end=${range.end}`).then(setSummary, (e) => setError(e.message));
  }, [base, range]);

  const latest = periods?.[0]?.period;
  const choices = useMemo(() => {
    if (!periods) return [];
    const out: Range[] = periods.slice(0, 24).map((p) => monthRange(p.period));
    const quarters = new Map<string, Range>(), years = new Map<string, Range>();
    for (const p of periods) { const q = quarterRange(p.period); quarters.set(q.label, q); const y = yearRange(p.period); years.set(y.label, y); }
    return [...out, ...quarters.values(), ...years.values()];
  }, [periods]);

  const act = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError(undefined);
    try { await fn(); await loadPeriods(); } catch (e) { setError((e as Error).message); } finally { setBusy(undefined); }
  };
  const update = (p: string, body: object) => act(p, () => api(`${base}/periods/${p}`, { method: "PUT", body: JSON.stringify(body) }));

  if (error && !periods) return <div className="mx-auto max-w-4xl p-6"><ErrorNote>{error}</ErrorNote></div>;
  if (!periods) return <Loading />;
  const t = summary?.totals;
  const slug = (client?.name ?? "company").toLowerCase().replace(/[^a-z0-9]+/g, "-");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm"><Link href="/dashboard/books" className="text-indigo-600 hover:underline">← All companies</Link>
            {client && client.role !== "bookkeeper" && <> · <Link href={`/dashboard/${businessId}`} className="text-indigo-600 hover:underline">Dashboard</Link></>}</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">📒 {client?.name ?? "Books"}</h1>
          <p className="text-sm text-slate-500">Sales, refunds, tax and records. Money records are kept for good; each finished month is also saved as a records file.</p>
        </div>
        <label className="text-sm">
          <span className="mr-2 text-slate-600">Period</span>
          <select className={`${inputClass} w-auto`} value={range ? `${range.start}|${range.end}` : ""}
            onChange={(e) => { const c = choices.find((x) => `${x.start}|${x.end}` === e.target.value); if (c) setRange(c); }}>
            {choices.length === 0 && <option>No finished months yet</option>}
            {choices.map((c) => <option key={`${c.start}|${c.end}`} value={`${c.start}|${c.end}`}>{c.label}</option>)}
          </select>
        </label>
      </div>
      <ErrorNote>{error}</ErrorNote>

      {range && (
        <Card title={`Summary: ${range.label}`} description={summary ? `${summary.timezone} · ${summary.tax_label} ${summary.tax_rate}%` : undefined}
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={!!busy} onClick={() => act("ledger", () => downloadFile(`${base}/export?kind=ledger&start=${range.start}&end=${range.end}`, `${slug}-ledger-${range.start}-${range.end}.csv`))}>⬇ Ledger (CSV)</Button>
              <Button variant="secondary" disabled={!!busy} onClick={() => act("journal", () => downloadFile(`${base}/export?kind=journal&start=${range.start}&end=${range.end}`, `${slug}-journal-${range.start}-${range.end}.csv`))}
                title="Double-entry journal lines to import into QuickBooks, Xero and similar">⬇ Journal for QuickBooks / Xero</Button>
            </div>
          }>
          {!t ? <Loading /> : (
            <>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Gross sales", t.gross], ["Refunds", -t.refunds], ["Net sales", t.net], [`${summary!.tax_label} collected`, t.tax],
                  ["Tips (owed to staff)", t.tips], ["Discounts given", t.discounts], ["Gift cards sold", t.gift_cards_sold], ["Paid with gift cards", t.paid_with_gift_cards],
                ].map(([label, cents]) => (
                  <div key={label as string} className="rounded-lg bg-slate-50 px-3 py-2">
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="text-lg font-semibold tabular-nums text-slate-900">{money(cents as number)}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-1">Where</th><th className="text-right">Sales</th><th className="text-right">Net</th><th className="text-right">Tax</th></tr></thead>
                  <tbody>{summary!.sources.map((s) => <tr key={s.source} className="border-t border-slate-100"><td className="py-1.5">{s.label}</td><td className="text-right tabular-nums">{s.count}</td><td className="text-right tabular-nums">{money(s.net)}</td><td className="text-right tabular-nums">{money(s.tax)}</td></tr>)}
                    {summary!.sources.length === 0 && <tr><td colSpan={4} className="py-3 text-slate-500">No sales in this period.</td></tr>}</tbody>
                </table>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-1">Paid by</th><th className="text-right">Net</th></tr></thead>
                  <tbody>{summary!.payment_methods.map((m) => <tr key={m.method} className="border-t border-slate-100"><td className="py-1.5 capitalize">{m.method}</td><td className="text-right tabular-nums">{money(m.net)}</td></tr>)}</tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-slate-500">Gift cards are money held for customers until spent: their balance changed by {money(summary!.gift_card_balance_change)} this period. Purchases paid with gift cards were counted when the cards were sold.</p>
            </>
          )}
        </Card>
      )}

      <Card title="Months" description="Each finished month's records file (every sale, refund and KIKI bill, with a journal and checksums) is made automatically. Closing a month saves its final records and stops them changing.">
        {periods.length === 0 ? <p className="text-sm text-slate-500">No finished months yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="py-2">Month</th><th>Records file</th><th>Status</th><th>Tax filed</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periods.map((p) => (
                  <Fragment key={p.period}>
                    <tr>
                      <td className="py-2.5 font-medium text-slate-900">{monthName(p.period)}{p.period === latest && <span className="ml-2 text-xs font-normal text-slate-400">latest</span>}</td>
                      <td className="text-slate-600">
                        {p.archived ? (
                          <button type="button" className="text-indigo-600 hover:underline" disabled={!!busy}
                            onClick={() => act(p.period, () => downloadFile(`${base}/periods/${p.period}/file`, `${slug}-books-${p.period}.zip`))}
                            title={`SHA-256 ${p.sha256}`}>⬇ {p.lines} lines · {fileSize(p.size_bytes ?? 0)}</button>
                        ) : <span className="text-rose-700">Not made yet</span>}
                        {!p.closed_at && <button type="button" className="ml-3 text-xs text-slate-500 hover:text-slate-800" disabled={!!busy} onClick={() => act(p.period, () => api(`${base}/periods/${p.period}/build`, { method: "POST" }))}>{p.archived ? "Remake" : "Make now"}</button>}
                      </td>
                      <td>
                        {p.closed_at
                          ? <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700" title={`Closed by ${p.closed_by}`}>Closed {new Date(p.closed_at).toLocaleDateString()}</span>
                          : <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">Open</span>}
                      </td>
                      <td className="text-slate-600">{p.tax_filed_at ? `${new Date(p.tax_filed_at + "T12:00").toLocaleDateString()}${p.tax_filed_ref ? ` · ${p.tax_filed_ref}` : ""}` : "—"}</td>
                      <td className="text-right">
                        <button type="button" className="rounded-md px-2.5 py-1 text-xs font-semibold text-indigo-600 ring-1 ring-indigo-200 hover:bg-indigo-50" onClick={() => setOpen(open === p.period ? null : p.period)}>
                          {open === p.period ? "Done" : "Manage"}
                        </button>
                      </td>
                    </tr>
                    {open === p.period && (
                      <tr><td colSpan={5} className="bg-slate-50 px-3 py-3">
                        <MonthEditor p={p} busy={!!busy}
                          onClose={async () => { if (await confirmAction(`Close ${monthName(p.period)}? Its records file is made from the records as they are now, and can't change until an owner or admin reopens the month.`, { okLabel: "Close month" })) await update(p.period, { closed: true }); }}
                          onReopen={async () => { if (await confirmAction(`Reopen ${monthName(p.period)}? Its records can be remade again.`, { okLabel: "Reopen" })) await update(p.period, { closed: false }); }}
                          canReopen={client?.role !== "bookkeeper"}
                          onSave={(body) => update(p.period, body)} />
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function MonthEditor({ p, busy, onClose, onReopen, canReopen, onSave }: {
  p: BookPeriod; busy: boolean; onClose: () => void; onReopen: () => void; canReopen: boolean; onSave: (body: object) => Promise<void>;
}) {
  const [filed, setFiled] = useState(p.tax_filed_at ?? "");
  const [ref, setRef] = useState(p.tax_filed_ref ?? "");
  const [notes, setNotes] = useState(p.notes);
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase text-slate-500">Month</p>
        {p.closed_at ? (
          <>
            <p className="text-sm text-slate-600">Closed by {p.closed_by} on {new Date(p.closed_at).toLocaleString()}.</p>
            {canReopen && <Button variant="secondary" disabled={busy} onClick={onReopen}>Reopen month</Button>}
          </>
        ) : <Button disabled={busy} onClick={onClose}>Close month</Button>}
        {p.built_at && <p className="text-xs text-slate-500">Records made {new Date(p.built_at).toLocaleString()} by {p.built_by}</p>}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase text-slate-500">Sales tax filed</p>
        <input type="date" className={inputClass} value={filed} onChange={(e) => setFiled(e.target.value)} aria-label="Date tax was filed" />
        <input className={inputClass} value={ref} maxLength={120} onChange={(e) => setRef(e.target.value)} placeholder="Confirmation number (optional)" aria-label="Filing reference" />
        <div className="flex gap-2">
          <Button variant="secondary" disabled={busy || !filed} onClick={() => onSave({ tax_filed_at: filed, tax_filed_ref: ref })}>Save</Button>
          {p.tax_filed_at && <Button variant="secondary" disabled={busy} onClick={() => onSave({ clear_tax_filed: true })}>Clear</Button>}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase text-slate-500">Notes</p>
        <textarea className={inputClass} rows={4} value={notes} maxLength={5000} onChange={(e) => setNotes(e.target.value)} placeholder="Anything to remember about this month" />
        <Button variant="secondary" disabled={busy || notes === p.notes} onClick={() => onSave({ notes })}>Save notes</Button>
      </div>
    </div>
  );
}
