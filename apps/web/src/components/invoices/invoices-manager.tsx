"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents, toDollars } from "@/lib/money";
import type { Doc } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { DocView } from "./doc-view";
import { confirmAction } from "@/lib/dialog";

interface Summary { documents: Doc[]; unpaid_cents: number; overdue_cents: number; quotes_waiting: number; paid_30_days_cents: number }

const STATUS: Record<string, [string, string]> = {
  draft: ["Draft", "bg-slate-100 text-slate-600"], sent: ["Sent", "bg-indigo-50 text-indigo-700"], accepted: ["Accepted", "bg-green-50 text-green-700"],
  declined: ["Declined", "bg-slate-100 text-slate-500"], invoiced: ["Invoiced", "bg-slate-100 text-slate-600"], paid: ["Paid", "bg-green-50 text-green-700"],
  void: ["Void", "bg-slate-100 text-slate-400"], overdue: ["Overdue", "bg-red-50 text-red-700"], expired: ["Expired", "bg-amber-50 text-amber-800"],
};
const day = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");

export function Badge({ status }: { status: string }) {
  const [label, look] = STATUS[status] ?? [status, "bg-slate-100"];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${look}`}>{label}</span>;
}

export function InvoicesManager({ businessId, businessName, manager }: { businessId: string; businessName: string; manager: boolean }) {
  const [kind, setKind] = useState<"" | "quote" | "invoice">("");
  const { data, error, reload } = useApi<Summary>(`/businesses/${businessId}/documents${kind ? `?kind=${kind}` : ""}`);
  const [editing, setEditing] = useState<Doc | "quote" | "invoice" | null>(null);
  // ?open=<id> opens that quote or invoice (e.g. from a venue hire request).
  const [open, setOpen] = useState<string | undefined>(() => (typeof window === "undefined" ? undefined : new URLSearchParams(window.location.search).get("open") ?? undefined));

  if (editing) {
    return <DocForm businessId={businessId} doc={typeof editing === "string" ? undefined : editing} kind={typeof editing === "string" ? editing : editing.kind}
      onDone={(id) => { setEditing(null); if (id) setOpen(id); reload(); }} />;
  }
  if (open) return <DocDetail businessId={businessId} businessName={businessName} docId={open} manager={manager} onOpen={setOpen} onEdit={setEditing} onBack={() => { setOpen(undefined); reload(); }} />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Unpaid invoices" value={money(data.unpaid_cents)} />
        <Stat label="Overdue" value={money(data.overdue_cents)} alert={data.overdue_cents > 0} />
        <Stat label="Quotes waiting for an answer" value={String(data.quotes_waiting)} />
        <Stat label="Received (30 days)" value={money(data.paid_30_days_cents)} />
      </div>
      <Card
        title="Quotes & invoices"
        action={manager && <div className="flex gap-2"><Button variant="secondary" onClick={() => setEditing("quote")}>New quote</Button><Button onClick={() => setEditing("invoice")}>New invoice</Button></div>}
      >
        <div className="mb-4 flex w-fit gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
          {([["", "All"], ["quote", "Quotes"], ["invoice", "Invoices"]] as const).map(([v, label]) => (
            <button key={v} onClick={() => setKind(v)} className={`rounded-md px-3 py-1 ${kind === v ? "bg-white shadow-sm" : "text-slate-500"}`}>{label}</button>
          ))}
        </div>
        {data.documents.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">Nothing here yet. Send a quote for your next job, or invoice one you&apos;ve finished.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500"><tr><th className="py-2 font-medium">Number</th><th className="font-medium">Customer</th><th className="font-medium">Status</th><th className="text-right font-medium">Total</th><th className="text-right font-medium">Balance</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.documents.map((d) => (
                  <tr key={d.id} onClick={() => setOpen(d.id)} className="cursor-pointer hover:bg-slate-50">
                    <td className="py-2.5 font-mono">{d.label}</td>
                    <td>{d.customer_name}<span className="block text-xs text-slate-500">{d.title || d.customer_email}</span></td>
                    <td><Badge status={d.status} />{d.kind === "invoice" && d.due_date && ["sent", "overdue"].includes(d.status) && <span className="ml-2 text-xs text-slate-500">due {day(d.due_date)}</span>}</td>
                    <td className="text-right">{money(d.total_cents)}</td>
                    <td className="text-right font-medium">{d.kind === "invoice" && !["void"].includes(d.status) ? money(d.total_cents - d.paid_cents) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${alert ? "text-red-600" : "text-slate-900"}`}>{value}</p>
    </div>
  );
}

function DocDetail({ businessId, businessName, docId, manager, onBack, onEdit, onOpen }: {
  businessId: string; businessName: string; docId: string; manager: boolean; onBack: () => void; onEdit: (d: Doc) => void; onOpen: (id: string) => void;
}) {
  const path = `/businesses/${businessId}/documents/${docId}`;
  const { data: d, error, reload } = useApi<Doc>(path);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [paying, setPaying] = useState(false);

  async function run(action: string, opts: { method?: string; body?: object; done?: string } = {}) {
    setBusy(true);
    setActionError(undefined);
    setMsg(undefined);
    try {
      const r = await api<Doc | null>(`${path}${action}`, { method: opts.method ?? "POST", body: opts.body ? JSON.stringify(opts.body) : undefined });
      if (opts.done) setMsg(opts.done);
      if (action === "/invoice" && r) onOpen(r.id);
      else if (opts.method === "DELETE") onBack();
      else reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
    setBusy(false);
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!d) return <Loading />;
  const editable = ["draft", "sent", "expired", "overdue"].includes(d.status) && d.paid_cents === 0;
  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm text-slate-500 hover:text-slate-800">← Quotes & invoices</button>
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <DocView doc={d} businessName={businessName} />
        <div className="space-y-4">
          <Card>
            <div className="flex items-center justify-between"><span className="font-mono font-semibold">{d.label}</span><Badge status={d.status} /></div>
            <ul className="mt-3 space-y-1 text-xs text-slate-500">
              <li>Created {day(d.created_at)}</li>
              {d.sent_at && <li>Sent {day(d.sent_at)}</li>}
              {d.viewed_at && <li>Opened by the customer {day(d.viewed_at)}</li>}
              {d.accepted_at && <li>Accepted {day(d.accepted_at)} (signed “{d.signed_name}”)</li>}
              {d.decline_reason && <li>Declined: “{d.decline_reason}”</li>}
              {d.paid_at && <li>Paid in full {day(d.paid_at)}</li>}
            </ul>
            {manager && (
              <div className="mt-4 space-y-2">
                {["draft", "sent", "expired", "overdue"].includes(d.status) && (
                  <Button className="w-full" disabled={busy} onClick={() => run("/send", { done: `Emailed to ${d.customer_email}.` })}>{d.status === "draft" ? `Send ${d.kind}` : "Send again"}</Button>
                )}
                {d.kind === "invoice" && ["sent", "overdue"].includes(d.status) && <Button variant="secondary" className="w-full" disabled={busy} onClick={() => run("/remind", { done: "Reminder sent." })}>Send a reminder</Button>}
                {d.kind === "quote" && d.status === "accepted" && <Button className="w-full" disabled={busy} onClick={() => run("/invoice")}>Create invoice</Button>}
                {d.kind === "invoice" && ["draft", "sent", "overdue"].includes(d.status) && <Button variant="secondary" className="w-full" disabled={busy} onClick={() => setPaying(!paying)}>Record a payment</Button>}
                {editable && <Button variant="secondary" className="w-full" disabled={busy} onClick={() => onEdit(d)}>Edit</Button>}
                {d.status !== "draft" && <Button variant="secondary" className="w-full" onClick={() => { navigator.clipboard.writeText(d.link); setMsg("Link copied. Share it by text or email."); }}>Copy customer link</Button>}
                {d.status === "draft" && <button disabled={busy} onClick={async () => (await confirmAction("Delete this draft?")) && run("", { method: "DELETE" })} className="w-full text-sm text-slate-400 hover:text-red-600">Delete draft</button>}
                {d.kind === "invoice" && ["draft", "sent", "overdue"].includes(d.status) && <button disabled={busy} onClick={async () => (await confirmAction("Void this invoice? The customer can't pay it anymore.")) && run("/void")} className="w-full text-sm text-slate-400 hover:text-red-600">Void invoice</button>}
              </div>
            )}
            {msg && <p className="mt-3 text-sm text-green-700">{msg}</p>}
            <div className="mt-2"><ErrorNote>{actionError}</ErrorNote></div>
          </Card>
          {paying && <RecordPayment owed={d.total_cents - d.paid_cents} onSave={(body) => { setPaying(false); run("/payments", { body, done: "Payment recorded." }); }} />}
          {d.kind === "invoice" && d.status !== "void" && !d.repeat_of_id && (
            <Repeat doc={d} manager={manager} busy={busy} onSave={(body) => run("/repeat", { method: "PUT", body, done: body.every ? "Repeating invoice set." : "It won't repeat anymore." })} />
          )}
          {d.repeat_of_id && <p className="text-xs text-slate-500">🔁 Sent automatically from a repeating invoice. <button onClick={() => onOpen(d.repeat_of_id!)} className="font-medium text-indigo-600 hover:underline">See the original</button></p>}
        </div>
      </div>
    </div>
  );
}

function RecordPayment({ owed, onSave }: { owed: number; onSave: (body: object) => void }) {
  const [amount, setAmount] = useState(toDollars(owed));
  const [method, setMethod] = useState("cash");
  const [ref, setRef] = useState("");
  return (
    <Card title="Record a payment" description="Money you received outside KIKI.">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); const c = toCents(amount); if (c) onSave({ amount_cents: c, method, ref: ref || null }); }} className="space-y-3">
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount" className={inputClass} />
        <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="How" className={inputClass}>
          <option value="cash">Cash</option><option value="check">Check</option><option value="transfer">Bank transfer</option><option value="other">Other</option>
        </select>
        <input maxLength={120} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Check # or note (optional)" aria-label="Reference" className={inputClass} />
        <Button type="submit">Save payment</Button>
      </form>
    </Card>
  );
}

interface FormLine { description: string; quantity: string; price: string }

function DocForm({ businessId, doc, kind, onDone }: { businessId: string; doc?: Doc; kind: "quote" | "invoice"; onDone: (id?: string) => void }) {
  const [v, setV] = useState({
    customer_name: doc?.customer_name ?? "", customer_email: doc?.customer_email ?? "", customer_phone: doc?.customer_phone ?? "", customer_address: doc?.customer_address ?? "",
    title: doc?.title ?? "", discount: doc?.discount_cents ? toDollars(doc.discount_cents) : "", tax: doc ? String(Number(doc.tax_percent)) : "",
    deposit: String(doc?.deposit_percent ?? (kind === "quote" ? 0 : 0)), notes: doc?.notes ?? "", valid_until: doc?.valid_until ?? "", due_date: doc?.due_date ?? "",
  });
  const [lines, setLines] = useState<FormLine[]>(doc?.lines.map((l) => ({ description: l.description, quantity: String(Number(l.quantity)), price: toDollars(l.unit_cents) })) ?? [{ description: "", quantity: "1", price: "" }]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  // Live totals while typing (the server works them out again when saving).
  const subtotal = lines.reduce((s, l) => s + Math.round((Number(l.quantity) || 0) * (toCents(l.price) ?? 0)), 0);
  const discount = toCents(v.discount) ?? 0;
  const tax = Math.round(Math.max(subtotal - discount, 0) * (Number(v.tax) || 0) / 100);
  const total = Math.max(subtotal - discount, 0) + tax;

  async function save(e: FormEvent) {
    e.preventDefault();
    const clean = lines.filter((l) => l.description.trim());
    if (!clean.length) return setError("Add at least one line");
    if (clean.some((l) => toCents(l.price) === null || !(Number(l.quantity) > 0))) return setError("Check the quantities and prices");
    setBusy(true);
    setError(undefined);
    const body = {
      kind, customer_name: v.customer_name, customer_email: v.customer_email, customer_phone: v.customer_phone || null, customer_address: v.customer_address || null,
      title: v.title, lines: clean.map((l) => ({ description: l.description, quantity: l.quantity, unit_cents: toCents(l.price) })),
      discount_cents: discount, tax_percent: v.tax || "0", deposit_percent: Number(v.deposit) || 0, notes: v.notes,
      valid_until: kind === "quote" ? v.valid_until || null : null, due_date: kind === "invoice" ? v.due_date || null : null,
    };
    try {
      const saved = await api<Doc>(`/businesses/${businessId}/documents${doc ? `/${doc.id}` : ""}`, { method: doc ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone(saved.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  const input = `mt-1 ${inputClass}`;
  const cell = "rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300";
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={() => onDone(doc?.id)} className="text-sm text-slate-500 hover:text-slate-800">← Back</button>
      <Card title={`${doc ? "Edit" : "New"} ${kind}`}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Customer name<input required maxLength={120} value={v.customer_name} onChange={set("customer_name")} className={input} /></label>
          <label className={label}>Customer email<input required type="email" value={v.customer_email} onChange={set("customer_email")} className={input} /></label>
          <label className={label}>Phone (optional)<input maxLength={40} value={v.customer_phone} onChange={set("customer_phone")} className={input} /></label>
          <label className={label}>Address (optional)<input maxLength={300} value={v.customer_address} onChange={set("customer_address")} className={input} /></label>
          <label className={`${label} sm:col-span-2`}>What it&apos;s for<input maxLength={160} value={v.title} onChange={set("title")} placeholder="Move-out deep clean, 3-bed apartment" className={input} /></label>
        </div>
      </Card>
      <Card title="Items">
        <div className="space-y-2">
          <div className="hidden grid-cols-[1fr_80px_110px_100px_24px] gap-2 text-xs text-slate-500 sm:grid"><span>Description</span><span>Qty / hours</span><span>Price ($)</span><span className="text-right">Amount</span><span /></div>
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[1fr_80px_110px_100px_24px] items-center gap-2">
              <input value={l.description} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} placeholder="Service or item" aria-label="Description" className={cell} />
              <input inputMode="decimal" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} aria-label="Quantity" className={cell} />
              <input inputMode="decimal" value={l.price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} placeholder="0.00" aria-label="Price" className={cell} />
              <span className="text-right text-sm font-medium">{money(Math.round((Number(l.quantity) || 0) * (toCents(l.price) ?? 0)))}</span>
              {lines.length > 1 ? <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove line">✕</button> : <span />}
            </div>
          ))}
          <button type="button" onClick={() => setLines([...lines, { description: "", quantity: "1", price: "" }])} className="text-sm font-semibold text-indigo-600">+ Add a line</button>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <label className={label}>Discount ($)<input inputMode="decimal" value={v.discount} onChange={set("discount")} placeholder="0" className={input} /></label>
          <label className={label}>Sales tax (%)<input inputMode="decimal" value={v.tax} onChange={set("tax")} placeholder="0" className={input} /></label>
          {kind === "quote" ? (
            <label className={label}>Deposit to accept
              <select value={v.deposit} onChange={set("deposit")} className={input}>{[0, 10, 20, 25, 30, 50, 100].map((p) => <option key={p} value={p}>{p ? `${p}% upfront` : "No deposit"}</option>)}</select>
            </label>
          ) : (
            <label className={label}>Due date<input type="date" value={v.due_date} onChange={set("due_date")} className={input} /></label>
          )}
          {kind === "quote" && <label className={label}>Valid until<input type="date" value={v.valid_until} onChange={set("valid_until")} className={input} /></label>}
        </div>
        <p className="mt-4 text-right text-lg font-bold text-slate-900">Total {money(total)}{kind === "quote" && Number(v.deposit) > 0 && <span className="block text-sm font-normal text-slate-500">Deposit {money(Math.round(total * Number(v.deposit) / 100))}</span>}</p>
      </Card>
      <Card title="Notes & terms" description="What's included, payment terms, cancellation policy… shown to the customer.">
        <textarea rows={4} maxLength={4000} value={v.notes} onChange={set("notes")} className={inputClass} />
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        <Button type="button" variant="secondary" onClick={() => onDone(doc?.id)}>Cancel</Button>
      </div>
      <p className="text-xs text-slate-500">Saving keeps it as a draft (or updates the sent one). You send it from the next screen.</p>
    </form>
  );
}


const EVERY: [string, string][] = [["week", "Every week"], ["2weeks", "Every 2 weeks"], ["month", "Every month"], ["quarter", "Every 3 months"], ["year", "Every year"]];

/** Send a fresh copy of this invoice on a schedule (a monthly cleaning or lawn plan, a retainer). */
function Repeat({ doc, manager, busy, onSave }: { doc: Doc; manager: boolean; busy: boolean; onSave: (body: { every: string | null; until?: string | null }) => void }) {
  const [every, setEvery] = useState(doc.repeat_every ?? "month");
  const [until, setUntil] = useState(doc.repeat_until ?? "");
  const on = !!doc.repeat_every;
  const pretty = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return (
    <Card>
      <p className="font-semibold text-slate-900">🔁 Repeat this invoice</p>
      {on ? (
        <p className="mt-1 text-sm text-slate-600">
          {EVERY.find(([k]) => k === doc.repeat_every)?.[1]}: the next copy goes to {doc.customer_email} on {pretty(doc.next_issue_on!)}
          {doc.repeat_until ? `, until ${pretty(doc.repeat_until)}` : ""}.
        </p>
      ) : (
        <p className="mt-1 text-sm text-slate-500">Send {doc.customer_name.split(" ")[0]} a fresh copy on a schedule, with a pay link each time.</p>
      )}
      {manager && (
        <div className="mt-3 space-y-2 text-sm">
          <select value={every} onChange={(e) => setEvery(e.target.value as typeof every)} className="w-full rounded-lg border-0 px-2 py-1.5 ring-1 ring-slate-300">
            {EVERY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <label className="flex items-center gap-2 text-slate-600">Until (optional)
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="flex-1 rounded-lg border-0 px-2 py-1 ring-1 ring-slate-300" />
          </label>
          <Button className="w-full" disabled={busy} onClick={() => onSave({ every, until: until || null })}>{on ? "Update" : "Start repeating"}</Button>
          {on && <button disabled={busy} onClick={() => onSave({ every: null })} className="w-full text-sm text-slate-400 hover:text-red-600">Stop repeating</button>}
        </div>
      )}
    </Card>
  );
}
