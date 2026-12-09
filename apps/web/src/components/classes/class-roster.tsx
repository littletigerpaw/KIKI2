"use client";

import { useState, type FormEvent } from "react";
import { Button, ErrorNote, inputClass, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface Person {
  booking_id: string; name: string; email: string; phone: string | null; notes: string | null; party_size: number;
  status: "confirmed" | "completed" | "no_show"; pack_credits: number; price_cents: number; visits: number;
  waiver: { signed: number; needed: number; url: string } | null;
}
interface Roster {
  service_id: string; name: string; starts_at: string; ends_at: string; capacity: number; instructor: string | null;
  cancelled: boolean; booked: number; checked_in: number; people: Person[];
  waiting: { name: string; party_size: number; status: string }[];
}

/** One class's roster: check people in, mark no-shows, add walk-ins at the desk. */
export function ClassRoster({ businessId, serviceId, startsAt, onChange }: { businessId: string; serviceId: string; startsAt: string; onChange: () => void }) {
  const query = `service_id=${serviceId}&starts_at=${encodeURIComponent(startsAt)}`;
  const { data: roster, error, reload, setData } = useApi<Roster>(`/businesses/${businessId}/classes/roster?${query}`);
  const [actionError, setActionError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  async function run(fn: () => Promise<Roster | unknown>, replace = false) {
    setBusy(true);
    setActionError(undefined);
    try {
      const out = await fn();
      if (replace) setData(out as Roster);
      else reload();
      onChange();
      setBusy(false);
      return true;
    } catch (e) {
      setActionError((e as Error).message);
      setBusy(false);
      return false;
    }
  }

  const mark = (p: Person, status: Person["status"]) =>
    run(() => api(`/businesses/${businessId}/bookings/${p.booking_id}`, { method: "PATCH", body: JSON.stringify({ status }) }));
  const markRest = (status: "completed" | "no_show") =>
    run(() => api<Roster>(`/businesses/${businessId}/classes/attendance`, { method: "POST", body: JSON.stringify({ service_id: serviceId, starts_at: startsAt, status }) }), true);

  if (!roster) return error ? <ErrorNote>{error}</ErrorNote> : <Loading />;
  const started = new Date(roster.starts_at) <= new Date();
  const ended = new Date(roster.ends_at) <= new Date();
  const unmarked = roster.people.filter((p) => p.status === "confirmed").length;

  return (
    <div className="space-y-4 border-t border-slate-200 bg-slate-50/60 px-4 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-slate-600">
          <span className="font-semibold text-slate-900">{roster.checked_in}</span> of {roster.booked} checked in · {roster.capacity - roster.booked} {roster.capacity - roster.booked === 1 ? "spot" : "spots"} free
        </p>
        {!roster.cancelled && unmarked > 0 && (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => markRest("completed")} className="!px-3 !py-1.5 !text-xs">Check in everyone</Button>
            {started && <Button variant="secondary" disabled={busy} onClick={() => markRest("no_show")} className="!px-3 !py-1.5 !text-xs">Mark the rest no-show</Button>}
          </>
        )}
        {!roster.cancelled && !ended && !adding && <Button disabled={busy} onClick={() => setAdding(true)} className="!px-3 !py-1.5 !text-xs">+ Walk-in</Button>}
      </div>
      <ErrorNote>{actionError}</ErrorNote>
      {adding && (
        <WalkIn businessId={businessId} serviceId={serviceId} startsAt={startsAt} onCancel={() => setAdding(false)}
          onAdded={(r) => { setData(r); setAdding(false); onChange(); }} />
      )}

      {roster.people.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-500">Nobody booked yet.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-lg bg-white ring-1 ring-slate-200">
          {roster.people.map((p) => (
            <li key={p.booking_id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">
                  {p.name}{p.party_size > 1 && <span className="text-slate-500"> × {p.party_size}</span>}
                  {p.email && (p.visits === 0
                    ? <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700">First visit</span>
                    : <span className="ml-2 text-xs text-slate-400">{p.visits} {p.visits === 1 ? "visit" : "visits"}</span>)}
                </p>
                <p className="text-xs text-slate-500">
                  {p.pack_credits ? "Class pack" : p.price_cents ? `Pays ${money(p.price_cents)} at the desk` : "Free"}
                  {p.waiver && (p.waiver.signed >= p.waiver.needed
                    ? " · Waiver signed"
                    : <> · <span className="font-medium text-amber-700">Waiver not signed ({p.waiver.signed}/{p.waiver.needed})</span>{" "}
                        <a href={p.waiver.url} target="_blank" rel="noreferrer" className="font-medium text-indigo-600 hover:underline">Sign now</a></>)}
                  {p.phone && ` · ${p.phone}`}
                </p>
                {p.notes && <p className="mt-0.5 text-xs italic text-slate-500">“{p.notes}”</p>}
              </div>
              {p.status === "confirmed" ? (
                <div className="flex gap-2">
                  {started && <button disabled={busy} onClick={() => mark(p, "no_show")} className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50">No-show</button>}
                  <button disabled={busy} onClick={() => mark(p, "completed")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">Check in</button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs">
                  {p.status === "completed"
                    ? <span className="font-semibold text-emerald-700">✓ Here</span>
                    : <span className="font-semibold text-red-600">No-show</span>}
                  <button disabled={busy} onClick={() => mark(p, "confirmed")} className="text-slate-500 hover:text-slate-800 hover:underline">Undo</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {roster.waiting.length > 0 && (
        <div className="text-sm">
          <p className="font-medium text-slate-700">Waitlist</p>
          <ol className="mt-1 list-decimal pl-5 text-slate-600">
            {roster.waiting.map((w, i) => (
              <li key={i}>{w.name}{w.party_size > 1 ? ` × ${w.party_size}` : ""}{w.status === "offered" ? " (offered a spot)" : ""}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function WalkIn({ businessId, serviceId, startsAt, onAdded, onCancel }: {
  businessId: string; serviceId: string; startsAt: string; onAdded: (r: Roster) => void; onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [party, setParty] = useState(1);
  const [usePack, setUsePack] = useState(false);
  const [checkIn, setCheckIn] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onAdded(await api<Roster>(`/businesses/${businessId}/classes/walk-in`, {
        method: "POST",
        body: JSON.stringify({ service_id: serviceId, starts_at: startsAt, name, email: email || null, party_size: party, use_pack: usePack, check_in: checkIn }),
      }));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <p className="text-sm font-semibold text-slate-900">Add a walk-in</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_5rem]">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className={inputClass} />
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (optional)" className={inputClass} />
        <input type="number" min={1} max={20} value={party} onChange={(e) => setParty(Number(e.target.value) || 1)} aria-label="People" className={inputClass} />
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-700">
        <label className="flex items-center gap-2"><input type="checkbox" checked={usePack} onChange={(e) => setUsePack(e.target.checked)} /> Use their class pack</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={checkIn} onChange={(e) => setCheckIn(e.target.checked)} /> Check in now</label>
      </div>
      {email && <p className="text-xs text-slate-500">If this class needs a waiver, we email them the form, and you can open it here to sign at the desk.</p>}
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !name.trim()}>{busy ? "Adding…" : "Add"}</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
