"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents } from "@/lib/money";
import { useApi } from "@/lib/use-api";
import { ask } from "@/lib/dialog";

interface GiftCard {
  id: string; code: string; initial_cents: number; balance_cents: number; status: "active" | "disabled"; source: "sold" | "issued";
  purchaser_name: string | null; purchaser_email: string | null; recipient_name: string | null; recipient_email: string | null;
  message: string | null; note: string | null; created_at: string;
}
interface Detail extends GiftCard {
  history: { amount_cents: number; kind: string; ref: string | null; balance_after: number; by_email: string | null; created_at: string }[];
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const KIND: Record<string, string> = { issue: "Created", redeem: "Spent", refund: "Refunded", adjust: "Adjusted" };

export function GiftCardsManager({ businessId, manager }: { businessId: string; manager: boolean }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, reload } = useApi<{ cards: GiftCard[]; outstanding_cents: number; sold_cents: number; active: number }>(
    `/businesses/${businessId}/gift-cards${search ? `?q=${encodeURIComponent(search)}` : ""}`,
  );
  const [open, setOpen] = useState<string>();
  const [giving, setGiving] = useState(false);

  if (open) return <CardDetail businessId={businessId} cardId={open} manager={manager} onBack={() => { setOpen(undefined); reload(); }} />;
  if (giving) return <GiveCard businessId={businessId} onDone={(id) => { setGiving(false); if (id) setOpen(id); else reload(); }} />;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Sold online (all time)" value={data ? money(data.sold_cents) : "…"} />
        <Stat label="Unspent balances" value={data ? money(data.outstanding_cents) : "…"} hint="What customers can still spend with you" />
        <Stat label="Cards with a balance" value={data ? String(data.active) : "…"} />
      </div>
      <Card
        title="Gift cards"
        description="Customers buy them on your site's Gift cards page and spend them at checkout. Look one up to redeem it at the counter."
        action={manager && <Button onClick={() => setGiving(true)}>Give a gift card</Button>}
      >
        <form onSubmit={(e) => { e.preventDefault(); setSearch(q); }} className="mb-4 flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code, name or email" aria-label="Search gift cards" className={`max-w-sm ${inputClass}`} />
          <Button type="submit" variant="secondary">Search</Button>
          {search && <button type="button" onClick={() => { setQ(""); setSearch(""); }} className="text-sm text-slate-500">Clear</button>}
        </form>
        <ErrorNote>{error}</ErrorNote>
        {!data ? <Loading /> : data.cards.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">{search ? "No gift cards match." : "No gift cards yet."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500"><tr><th className="py-2 font-medium">Code</th><th className="font-medium">For</th><th className="font-medium">Balance</th><th className="font-medium">Created</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.cards.map((c) => (
                  <tr key={c.id} onClick={() => setOpen(c.id)} className="cursor-pointer hover:bg-slate-50">
                    <td className="py-2.5 font-mono">{c.code}{c.status === "disabled" && <span className="ml-2 rounded bg-slate-100 px-1.5 font-sans text-xs text-slate-500">Off</span>}</td>
                    <td>{c.recipient_name || c.recipient_email || c.purchaser_name || "—"}<span className="block text-xs text-slate-500">{c.source === "issued" ? "Given by the team" : `Bought by ${c.purchaser_name ?? c.purchaser_email}`}</span></td>
                    <td className="font-semibold">{money(c.balance_cents)}<span className="font-normal text-slate-500"> / {money(c.initial_cents)}</span></td>
                    <td className="text-slate-500">{day(c.created_at)}</td>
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

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

function CardDetail({ businessId, cardId, manager, onBack }: { businessId: string; cardId: string; manager: boolean; onBack: () => void }) {
  const path = `/businesses/${businessId}/gift-cards/${cardId}`;
  const { data: c, error, reload } = useApi<Detail>(path);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();

  async function run(action: string, body: object) {
    setBusy(true);
    setActionError(undefined);
    try {
      await api(`${path}/${action}`, { method: "POST", body: JSON.stringify(body) });
      setAmount("");
      setNote("");
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
    setBusy(false);
  }

  function redeem(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(amount);
    if (!cents) return setActionError("Enter the amount to take off");
    run("redeem", { amount_cents: cents, note: note || null });
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!c) return <Loading />;
  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm text-slate-500 hover:text-slate-800">← All gift cards</button>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card title={c.code} description={c.source === "issued" ? `Given by the team${c.note ? ` · ${c.note}` : ""}` : `Bought online by ${c.purchaser_name} (${c.purchaser_email})`}>
          <p className="text-3xl font-bold text-slate-900">{money(c.balance_cents)} <span className="text-base font-normal text-slate-500">left of {money(c.initial_cents)}</span></p>
          {(c.recipient_name || c.recipient_email) && <p className="mt-2 text-sm text-slate-600">For {c.recipient_name} {c.recipient_email && `(${c.recipient_email})`}</p>}
          {c.message && <p className="mt-2 text-sm text-slate-500 italic">“{c.message}”</p>}
          <h3 className="mt-6 text-sm font-semibold text-slate-900">History</h3>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {c.history.map((h, i) => (
              <li key={i} className="flex justify-between gap-3 py-2">
                <span>{KIND[h.kind] ?? h.kind}{h.ref ? ` · ${h.ref}` : ""}<span className="block text-xs text-slate-500">{day(h.created_at)}{h.by_email ? ` · ${h.by_email}` : ""}</span></span>
                <span className="text-right"><span className={h.amount_cents < 0 ? "text-slate-900" : "text-green-700"}>{h.amount_cents < 0 ? "−" : "+"}{money(Math.abs(h.amount_cents))}</span><span className="block text-xs text-slate-500">{money(h.balance_after)} left</span></span>
              </li>
            ))}
          </ul>
        </Card>
        <div className="space-y-6">
          <Card title="Redeem in person">
            {c.status === "disabled" ? <p className="text-sm text-slate-500">This card is switched off.</p> : (
              <form onSubmit={redeem} className="space-y-3">
                <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount ($)" aria-label="Amount" className={inputClass} />
                <input maxLength={80} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What for (optional)" aria-label="Note" className={inputClass} />
                <Button type="submit" disabled={busy || !amount}>Take off the card</Button>
              </form>
            )}
          </Card>
          {manager && (
            <Card title="Manage">
              <div className="space-y-3 text-sm">
                <button disabled={busy} onClick={async () => {
                  const raw = (await ask("Change the balance by how much? Use a minus for less (e.g. -5 or 10)"));
                  const why = raw ? (await ask("Reason (shown in the history)")) : null;
                  const cents = raw ? toCents(raw.replace("-", "")) : null;
                  if (cents && why) run("adjust", { amount_cents: raw!.trim().startsWith("-") ? -cents : cents, note: why });
                }} className="block font-medium text-indigo-600">Correct the balance</button>
                <button disabled={busy} onClick={() => run("status", { status: c.status === "active" ? "disabled" : "active" })} className={`block font-medium ${c.status === "active" ? "text-red-600" : "text-indigo-600"}`}>
                  {c.status === "active" ? "Switch off (e.g. reported lost)" : "Switch back on"}
                </button>
              </div>
            </Card>
          )}
          <ErrorNote>{actionError}</ErrorNote>
        </div>
      </div>
    </div>
  );
}

function GiveCard({ businessId, onDone }: { businessId: string; onDone: (id?: string) => void }) {
  const [v, setV] = useState({ amount: "25", recipient_name: "", recipient_email: "", message: "", note: "" });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(v.amount);
    if (!cents) return setError("Enter an amount");
    setBusy(true);
    try {
      const card = await api<GiftCard>(`/businesses/${businessId}/gift-cards`, { method: "POST", body: JSON.stringify({
        amount_cents: cents, recipient_name: v.recipient_name || null, recipient_email: v.recipient_email || null, message: v.message || null, note: v.note || null,
      }) });
      onDone(card.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={() => onDone()} className="text-sm text-slate-500 hover:text-slate-800">← All gift cards</button>
      <Card title="Give a gift card" description="For a prize, a thank-you or to make up for a bad experience. Free for them; it isn't counted as a sale.">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Amount ($)<input required inputMode="decimal" value={v.amount} onChange={set("amount")} className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Why (only your team sees this)<input maxLength={300} value={v.note} onChange={set("note")} placeholder="Raffle prize" className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Their name (optional)<input maxLength={120} value={v.recipient_name} onChange={set("recipient_name")} className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Their email (we&apos;ll send it)<input type="email" value={v.recipient_email} onChange={set("recipient_email")} className={`mt-1 ${inputClass}`} /></label>
          <label className={`${label} sm:col-span-2`}>Message (optional)<textarea rows={2} maxLength={500} value={v.message} onChange={set("message")} className={`mt-1 ${inputClass}`} /></label>
        </div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create gift card"}</Button>
        <Button type="button" variant="secondary" onClick={() => onDone()}>Cancel</Button>
      </div>
    </form>
  );
}
