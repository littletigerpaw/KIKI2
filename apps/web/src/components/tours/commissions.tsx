"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents } from "@/lib/money";
import type { PartnerBooking, PartnerTour } from "@/lib/types";
import { useApi } from "@/lib/use-api";

interface Summary {
  bookings: PartnerBooking[];
  pending_cents: number;
  paid_cents: number;
}

const LOOK: Record<PartnerBooking["status"], string> = {
  pending: "bg-amber-50 text-amber-700",
  paid: "bg-green-50 text-green-700",
  cancelled: "bg-slate-100 text-slate-500",
};

export function Commissions({ businessId, manager }: { businessId: string; manager: boolean }) {
  const path = `/businesses/${businessId}/partner-bookings`;
  const { data, error, reload } = useApi<Summary>(path);
  const { data: partners } = useApi<PartnerTour[]>(`/businesses/${businessId}/partner-tours`);
  const [adding, setAdding] = useState(false);
  const [actionError, setActionError] = useState<string>();

  async function setStatus(b: PartnerBooking, status: PartnerBooking["status"]) {
    setActionError(undefined);
    try {
      await api(`${path}/${b.id}`, {
        method: "PUT",
        body: JSON.stringify({ ...b, partner_tour_id: b.partner_tour_id, status }),
      });
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data || !partners) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200"><p className="text-sm text-slate-500">Owed to you</p><p className="mt-1 text-2xl font-semibold text-slate-900">{money(data.pending_cents)}</p></div>
        <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200"><p className="text-sm text-slate-500">Paid</p><p className="mt-1 text-2xl font-semibold text-slate-900">{money(data.paid_cents)}</p></div>
      </div>
      <Card
        title="Commission log"
        description="Log the bookings partners credit you for (from their affiliate reports), then mark them paid when the money arrives."
        action={!adding && <Button onClick={() => setAdding(true)}>Log a booking</Button>}
      >
        {adding && <LogForm path={path} partners={partners} onDone={() => { setAdding(false); reload(); }} />}
        <ErrorNote>{actionError}</ErrorNote>
        {data.bookings.length === 0 && !adding ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">Nothing logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr><th className="py-2">Tour</th><th className="py-2">Customer</th><th className="py-2">Date</th><th className="py-2 text-right">Booking</th><th className="py-2 text-right">Commission</th><th className="py-2">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2"><span className="font-medium text-slate-900">{b.tour_name}</span><span className="block text-xs text-slate-500">{b.operator_name}{b.reference ? ` · ${b.reference}` : ""}</span></td>
                    <td className="py-2 text-slate-600">{b.customer_name ?? "—"}{b.travelers ? ` (${b.travelers})` : ""}</td>
                    <td className="py-2 text-slate-600">{b.travel_date ?? "—"}</td>
                    <td className="py-2 text-right tabular-nums">{money(b.gross_cents)}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">{money(b.commission_cents)}</td>
                    <td className="py-2">
                      {manager ? (
                        <select value={b.status} onChange={(e) => setStatus(b, e.target.value as PartnerBooking["status"])} aria-label="Status" className={`rounded-full border-0 py-0.5 pr-7 pl-2 text-xs font-medium ${LOOK[b.status]}`}>
                          <option value="pending">Owed</option><option value="paid">Paid</option><option value="cancelled">Cancelled</option>
                        </select>
                      ) : (
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${LOOK[b.status]}`}>{b.status === "pending" ? "Owed" : b.status}</span>
                      )}
                    </td>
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

function LogForm({ path, partners, onDone }: { path: string; partners: PartnerTour[]; onDone: () => void }) {
  const [v, setV] = useState({ partner: partners[0]?.id ?? "", tour_name: "", operator_name: "", reference: "", customer_name: "", travel_date: "", travelers: "", gross: "", commission: "" });
  const [error, setError] = useState<string>();
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [key]: e.target.value });
  const partner = partners.find((p) => p.id === v.partner);

  async function save(e: FormEvent) {
    e.preventDefault();
    const gross = toCents(v.gross);
    const commission = v.commission.trim() ? toCents(v.commission) : null;
    if (gross === null || (v.commission.trim() && commission === null)) return setError("Enter amounts like 258 or 38.70");
    try {
      await api(path, {
        method: "POST",
        body: JSON.stringify({
          partner_tour_id: v.partner || null, tour_name: v.tour_name || null, operator_name: v.operator_name || null,
          reference: v.reference || null, customer_name: v.customer_name || null, travel_date: v.travel_date || null,
          travelers: v.travelers ? Number(v.travelers) : null, gross_cents: gross, commission_cents: commission,
        }),
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const input = `mt-1 ${inputClass}`;
  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="mb-5 space-y-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <label className={label}>Partner tour
        <select value={v.partner} onChange={set("partner")} className={input}>
          {partners.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.operator_name})</option>)}
          <option value="">Something else…</option>
        </select>
      </label>
      {!v.partner && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Tour<input required value={v.tour_name} onChange={set("tour_name")} className={input} /></label>
          <label className={label}>Operator<input required value={v.operator_name} onChange={set("operator_name")} className={input} /></label>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <label className={label}>Their booking #<input value={v.reference} onChange={set("reference")} className={input} /></label>
        <label className={label}>Customer<input value={v.customer_name} onChange={set("customer_name")} className={input} /></label>
        <label className={label}>Travel date<input type="date" value={v.travel_date} onChange={set("travel_date")} className={input} /></label>
        <label className={label}>Travelers<input type="number" min={1} value={v.travelers} onChange={set("travelers")} className={input} /></label>
        <label className={label}>Booking total ($)<input required inputMode="decimal" value={v.gross} onChange={set("gross")} className={input} /></label>
        <label className={label}>
          Commission ($)
          <input inputMode="decimal" value={v.commission} onChange={set("commission")} placeholder={partner?.commission_percent != null ? `${Number(partner.commission_percent)}% if empty` : "Required"} className={input} />
        </label>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3"><Button type="submit">Log booking</Button><Button type="button" variant="secondary" onClick={onDone}>Cancel</Button></div>
    </form>
  );
}
