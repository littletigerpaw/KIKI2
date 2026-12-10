"use client";

import { useState } from "react";
import { Card, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { TicketOrder } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ask } from "@/lib/dialog";

interface Request extends TicketOrder {
  operator_name: string | null;
  supplier: string | null;
  supplier_ref: string | null;
}

const SUPPLIER: Record<string, string> = { direct: "the operator directly", fareharbor: "FareHarbor", viator: "Viator", bokun: "Bókun", rezdy: "Rezdy", peek: "Peek" };
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function timeLeft(iso: string) {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (minutes < 60) return `${Math.max(minutes, 0)} min left`;
  return `${Math.round(minutes / 60)} h left`;
}

/** Partner-tour requests: book the seats with the operator, then confirm (or decline) here. */
export function Requests({ businessId }: { businessId: string }) {
  const { data: list, error, reload } = useApi<Request[]>(`/businesses/${businessId}/booking-requests`);
  const [numbers, setNumbers] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string>();

  async function decide(r: Request, confirm: boolean) {
    setActionError(undefined);
    let reason: string | null = null;
    if (!confirm) {
      reason = (await ask(`Why can't ${r.name}'s request be confirmed? (they'll see this)`, { value: "Not available on that date" }));
      if (reason === null) return;
    }
    try {
      await api(`/businesses/${businessId}/ticket-orders/${r.id}/${confirm ? "confirm" : "decline"}`, {
        method: "POST",
        body: JSON.stringify(confirm ? { supplier_confirmation: numbers[r.id] || null } : { reason }),
      });
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!list) return <Loading />;
  return (
    <Card title="Booking requests" description="Book these spots with the operator, then confirm here with their confirmation number. The customer gets their tickets by email.">
      <ErrorNote>{actionError}</ErrorNote>
      {list.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No requests waiting. Nice work.</p>
      ) : (
        <ul className="space-y-3">
          {list.map((r) => (
            <li key={r.id} className="rounded-lg p-4 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="text-sm">
                  <p className="font-semibold text-slate-900">{r.parent_name} · {when(r.starts_at)}</p>
                  <p className="text-slate-600">
                    #{r.number} {r.name} · {r.lines.map((l) => `${l.quantity} ${l.type}`).join(", ")} · {money(r.total_cents)}
                  </p>
                  <p className="text-slate-500">
                    {r.phone ? <a href={`tel:${r.phone}`} className="text-indigo-600">{r.phone}</a> : null} {r.email}
                  </p>
                  {r.notes && <p className="mt-1 text-xs font-medium text-amber-700">“{r.notes}”</p>}
                </div>
                {r.confirm_by && (
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                    Confirm by {when(r.confirm_by)} · {timeLeft(r.confirm_by)}
                  </span>
                )}
              </div>
              <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Book with <strong>{r.operator_name}</strong> via {SUPPLIER[r.supplier ?? "direct"] ?? r.supplier}
                {r.supplier_ref && (
                  <>
                    :{" "}
                    {/^https?:\/\//.test(r.supplier_ref) ? (
                      <a href={r.supplier_ref} target="_blank" rel="noreferrer" className="text-indigo-600 underline">{r.supplier_ref}</a>
                    ) : (
                      r.supplier_ref
                    )}
                  </>
                )}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={numbers[r.id] ?? ""}
                  onChange={(e) => setNumbers({ ...numbers, [r.id]: e.target.value })}
                  placeholder="Operator's confirmation #"
                  aria-label="Operator confirmation number"
                  className="w-56 rounded-md border-0 px-2 py-1.5 font-mono text-sm ring-1 ring-slate-300"
                />
                <button onClick={() => decide(r, true)} className="rounded-md bg-green-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-green-500">Confirm</button>
                <button onClick={() => decide(r, false)} className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-500 ring-1 ring-slate-300 hover:text-red-600">Decline</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
