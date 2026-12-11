"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { siteUrl } from "@/lib/industries";
import { shopApi } from "@/lib/shop-api";
import { useApi } from "@/lib/use-api";
import { dayIn, timeIn } from "@/lib/when";

// ---------- Shapes ----------

export interface GuestEntry {
  id: string; list_id: string; name: string; email: string | null; phone: string | null; plus: number; added_by: string;
  status: "on_list" | "cancelled"; arrived: number; arrived_at: string | null; created_at: string;
}
export interface GuestList {
  id: string; session_id: string; name: string; promoter: string | null; perk: string | null; capacity: number | null; max_plus: number;
  closes_at: string | null; public: boolean; share_token: string; people: number; arrived: number; open: boolean; entries: GuestEntry[];
}
interface PublicList { id: string; name: string; perk: string | null; max_plus: number; spots_left: number | null; closes_at: string; open: boolean }
interface Joined { name: string; plus: number; list_name: string; perk: string | null; event_name: string; starts_at: string; timezone: string; cancelled: boolean; token: string }
interface PromoterView {
  list_name: string; promoter: string | null; perk: string | null; event_name: string; starts_at: string; timezone: string;
  max_plus: number; spots_left: number | null; open: boolean; guests: { name: string; plus: number; arrived: number }[];
}

const plusLabel = (n: number) => (n === 0 ? "Just me" : `Me + ${n}`);

// ---------- Store: join a guest list for the date someone picked ----------

/** Under the ticket picker: the guest lists anyone can join for this date (nothing shows when there are none). */
export function GuestListJoin({ host, sessionId }: { host: string; sessionId: string }) {
  const [lists, setLists] = useState<PublicList[]>();
  const [picked, setPicked] = useState<string>();
  useEffect(() => {
    let stale = false;
    shopApi<PublicList[]>(host, `/event-dates/${sessionId}/guest-lists`).then((l) => { if (!stale) setLists(l); }).catch(() => {});
    return () => { stale = true; };
  }, [host, sessionId]);
  if (!lists?.length) return null;
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-4">
      <p className="text-sm font-semibold text-slate-900">Or get on the guest list</p>
      {lists.map((l) => (
        <div key={l.id} className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              <span className="font-medium text-slate-900">{l.name}</span>
              {l.perk && <span className="block text-xs text-[var(--store)]">{l.perk}</span>}
            </span>
            {!l.open ? <span className="text-xs text-slate-500">{l.spots_left === 0 ? "Full" : "Closed"}</span>
              : picked !== l.id && <button onClick={() => setPicked(l.id)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-[var(--store)] ring-1 ring-current">Join</button>}
          </div>
          {picked === l.id && l.open && <JoinForm host={host} list={l} />}
        </div>
      ))}
    </div>
  );
}

function JoinForm({ host, list }: { host: string; list: PublicList }) {
  const [v, setV] = useState({ name: "", email: "", phone: "", plus: 0 });
  const [done, setDone] = useState<Joined>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      setDone(await shopApi<Joined>(host, `/guest-lists/${list.id}/join`, { method: "POST", body: JSON.stringify({ ...v, phone: v.phone || null }) }));
    } catch (ex) {
      setError((ex as Error).message);
    }
    setBusy(false);
  }
  if (done) return <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">✓ You&apos;re on the list{done.plus ? ` (+${done.plus})` : ""}. Check your email; give your name at the door.</p>;
  return (
    <form onSubmit={submit} className="mt-3 space-y-2 text-sm">
      <input required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Your name (as on your ID)" aria-label="Name" className={inputClass} />
      <input required type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} placeholder="Email" aria-label="Email" className={inputClass} />
      <div className="flex gap-2">
        <input value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} placeholder="Phone (optional)" aria-label="Phone" className={inputClass} />
        {list.max_plus > 0 && (
          <select value={v.plus} onChange={(e) => setV({ ...v, plus: Number(e.target.value) })} aria-label="Guests" className={`w-auto ${inputClass}`}>
            {Array.from({ length: list.max_plus + 1 }, (_, i) => <option key={i} value={i}>{plusLabel(i)}</option>)}
          </select>
        )}
      </div>
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-2 font-semibold text-white disabled:opacity-50">{busy ? "Adding you…" : "Put me on the list"}</button>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}

// ---------- Store: a guest's own link (see or cancel their spot) ----------

export function GuestSpot({ host, base, token }: { host: string; base: string; token: string }) {
  const [spot, setSpot] = useState<Joined | null>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    shopApi<Joined>(host, `/guest-list/${token}`).then(setSpot).catch(() => setSpot(null));
  }, [host, token]);
  if (spot === undefined) return <Loading />;
  if (spot === null) return <p className="py-16 text-center text-slate-500">This link isn&apos;t valid.</p>;
  async function cancel() {
    if (!(await confirmAction("Come off the guest list?", { danger: true, okLabel: "Cancel my spot" }))) return;
    setBusy(true);
    setSpot(await shopApi<Joined>(host, `/guest-list/${token}/cancel`, { method: "POST" }));
    setBusy(false);
  }
  return (
    <div className="mx-auto max-w-md px-6 py-16 text-center">
      <p className="text-4xl" aria-hidden>{spot.cancelled ? "👋" : "🎟️"}</p>
      <h1 className="mt-4 text-xl font-semibold text-slate-900">{spot.cancelled ? "You're off the list" : "You're on the list"}</h1>
      <p className="mt-2 text-slate-600">
        {spot.name}{spot.plus ? ` + ${spot.plus}` : ""} · {spot.list_name}<br />
        <span className="font-medium text-slate-900">{spot.event_name}</span>, {dayIn(spot.starts_at, spot.timezone)} at {timeIn(spot.starts_at, spot.timezone)}
      </p>
      {spot.perk && !spot.cancelled && <p className="mt-3 font-medium text-[var(--store)]">{spot.perk}</p>}
      {!spot.cancelled && <p className="mt-3 text-sm text-slate-500">Give your name at the door and bring ID. The door team decides entry.</p>}
      {!spot.cancelled && <button onClick={cancel} disabled={busy} className="mt-6 text-sm font-medium text-slate-500 hover:text-rose-600">I can&apos;t make it, take me off</button>}
      <p className="mt-8"><Link href={`${base}/events`} className="text-sm font-semibold text-[var(--store)]">See all events</Link></p>
    </div>
  );
}

// ---------- Store: a promoter's private page ----------

export function PromoterPage({ host, token }: { host: string; token: string }) {
  const [view, setView] = useState<PromoterView | null>();
  const [v, setV] = useState({ name: "", email: "", plus: 0 });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    shopApi<PromoterView>(host, `/guest-lists/promoter/${token}`).then(setView).catch(() => setView(null));
  }, [host, token]);
  if (view === undefined) return <Loading />;
  if (view === null) return <p className="py-16 text-center text-slate-500">This link isn&apos;t valid anymore. Ask the venue for a new one.</p>;

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      setView(await shopApi<PromoterView>(host, `/guest-lists/promoter/${token}/entries`, { method: "POST", body: JSON.stringify({ ...v, email: v.email || null }) }));
      setV({ name: "", email: "", plus: 0 });
    } catch (ex) {
      setError((ex as Error).message);
    }
    setBusy(false);
  }
  const people = view.guests.reduce((n, g) => n + 1 + g.plus, 0);
  return (
    <div className="mx-auto max-w-lg space-y-6 px-6 py-12">
      <div>
        <p className="text-sm text-slate-500">{view.promoter ? `For ${view.promoter}` : "Promoter link"} · keep this link private</p>
        <h1 className="text-2xl font-semibold text-slate-900">{view.list_name}</h1>
        <p className="text-slate-600">{view.event_name}, {dayIn(view.starts_at, view.timezone)} at {timeIn(view.starts_at, view.timezone)}</p>
        {view.perk && <p className="mt-1 font-medium text-[var(--store)]">{view.perk}</p>}
      </div>
      {view.open ? (
        <form onSubmit={add} className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
          <p className="font-semibold text-slate-900">Add someone</p>
          <input required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Name (as on their ID)" aria-label="Name" className={inputClass} />
          <div className="flex gap-2">
            <input type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} placeholder="Their email (optional, sends a confirmation)" aria-label="Email" className={inputClass} />
            {view.max_plus > 0 && (
              <select value={v.plus} onChange={(e) => setV({ ...v, plus: Number(e.target.value) })} aria-label="Guests" className={`w-auto ${inputClass}`}>
                {Array.from({ length: view.max_plus + 1 }, (_, i) => <option key={i} value={i}>{i === 0 ? "No plus-one" : `+${i}`}</option>)}
              </select>
            )}
          </div>
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-2 font-semibold text-white disabled:opacity-50">Add to the list</button>
          <ErrorNote>{error}</ErrorNote>
        </form>
      ) : <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{view.spots_left === 0 ? "The list is full." : "The list is closed."}</p>}
      <div>
        <p className="text-sm font-semibold text-slate-900">On the list · {people} {people === 1 ? "person" : "people"}{view.spots_left != null ? ` · ${view.spots_left} spots left` : ""}</p>
        <ul className="mt-2 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
          {view.guests.length === 0 ? <li className="px-4 py-6 text-center text-sm text-slate-500">Nobody yet.</li> : view.guests.map((g, i) => (
            <li key={i} className="flex items-center justify-between px-4 py-2 text-sm">
              <span className="text-slate-900">{g.name}{g.plus ? <span className="text-slate-500"> +{g.plus}</span> : null}</span>
              {g.arrived > 0 && <span className="text-xs font-semibold text-emerald-700">✓ In</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------- Dashboard: the lists for one event date ----------

const EMPTY_LIST = { name: "Guest list", promoter: "", perk: "", capacity: "", max_plus: 1, closes: "", public: true };

export function GuestLists({ businessId, sessionId, storeAddress, manager }: { businessId: string; sessionId: string; storeAddress: string; manager: boolean }) {
  const base = `/businesses/${businessId}`;
  const { data: lists, error, reload } = useApi<GuestList[]>(`${base}/event-dates/${sessionId}/guest-lists`);
  const [form, setForm] = useState<typeof EMPTY_LIST>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [copied, setCopied] = useState<string>();

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setErr(undefined);
    try {
      await api(`${base}/event-dates/${sessionId}/guest-lists`, { method: "POST", body: JSON.stringify({
        name: form.name.trim(), promoter: form.promoter.trim() || null, perk: form.perk.trim() || null,
        capacity: form.capacity ? Number(form.capacity) : null, max_plus: form.max_plus,
        closes_at: form.closes ? new Date(form.closes).toISOString() : null, public: form.public }) });
      setForm(undefined);
      reload();
    } catch (ex) {
      setErr((ex as Error).message);
    }
    setBusy(false);
  }

  async function copyLink(l: GuestList) {
    await navigator.clipboard.writeText(`${siteUrl(storeAddress)}/promoter/${l.share_token}`);
    setCopied(l.id);
  }

  async function remove(l: GuestList) {
    if (!(await confirmAction(`Delete "${l.name}" and everyone on it?`, { danger: true, okLabel: "Delete" }))) return;
    await api(`${base}/guest-lists/${l.id}`, { method: "DELETE" });
    reload();
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!lists) return <Loading />;
  return (
    <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3 text-sm">
      {lists.length === 0 && !form && <p className="text-slate-500">No guest lists for this date yet.</p>}
      {lists.map((l) => (
        <div key={l.id} className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{l.name}</span>
            {l.promoter && <span className="text-xs text-slate-500">for {l.promoter}</span>}
            <span className="text-xs text-slate-500">· {l.people}{l.capacity ? `/${l.capacity}` : ""} on the list · {l.arrived} in</span>
            {!l.public && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 uppercase">Private</span>}
            {!l.open && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 uppercase">Closed</span>}
            <span className="ml-auto flex gap-3 text-xs font-medium">
              <button onClick={() => copyLink(l)} className="text-indigo-600">{copied === l.id ? "Link copied ✓" : "Copy promoter link"}</button>
              {manager && <button onClick={() => remove(l)} className="text-slate-400 hover:text-rose-600">Delete</button>}
            </span>
          </div>
          {l.perk && <p className="text-xs text-indigo-700">{l.perk}</p>}
          <GuestTable businessId={businessId} list={l} onChange={reload} />
        </div>
      ))}
      {manager && (form ? (
        <form onSubmit={create} className="grid gap-2 rounded-lg bg-white p-3 ring-1 ring-slate-200 sm:grid-cols-2">
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="List name" aria-label="List name" className={inputClass} />
          <input value={form.promoter} onChange={(e) => setForm({ ...form, promoter: e.target.value })} placeholder="Promoter (optional)" aria-label="Promoter" className={inputClass} />
          <input value={form.perk} onChange={(e) => setForm({ ...form, perk: e.target.value })} placeholder="Perk, e.g. Free entry before 11pm" aria-label="Perk" className={`sm:col-span-2 ${inputClass}`} />
          <input type="number" min={1} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} placeholder="Most people (blank = no limit)" aria-label="Capacity" className={inputClass} />
          <label className="flex items-center gap-2 text-slate-600">Plus-ones each
            <input type="number" min={0} max={20} value={form.max_plus} onChange={(e) => setForm({ ...form, max_plus: Number(e.target.value) })} className={`w-20 ${inputClass}`} />
          </label>
          <label className="text-slate-600">Sign-ups close (blank = when doors open)
            <input type="datetime-local" value={form.closes} onChange={(e) => setForm({ ...form, closes: e.target.value })} className={`mt-1 ${inputClass}`} />
          </label>
          <label className="flex items-center gap-2 self-end text-slate-700"><input type="checkbox" checked={form.public} onChange={(e) => setForm({ ...form, public: e.target.checked })} />
            Anyone can join on the store</label>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={busy}>Add list</Button>
            <Button type="button" variant="secondary" onClick={() => setForm(undefined)}>Cancel</Button>
          </div>
        </form>
      ) : <button onClick={() => setForm(EMPTY_LIST)} className="text-sm font-medium text-indigo-600">+ New guest list</button>)}
      <ErrorNote>{err}</ErrorNote>
    </div>
  );
}

/** Everyone on one list, with check-in buttons (tap the number that came in). */
export function GuestTable({ businessId, list, onChange }: { businessId: string; list: GuestList; onChange: () => void }) {
  const [adding, setAdding] = useState({ name: "", plus: 0 });
  const [err, setErr] = useState<string>();
  const on = list.entries.filter((e) => e.status === "on_list");

  async function arrive(e: GuestEntry, n: number) {
    setErr(undefined);
    try {
      await api(`/businesses/${businessId}/guest-entries/${e.id}`, { method: "PATCH", body: JSON.stringify({ arrived: n }) });
      onChange();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }
  async function add(ev: FormEvent) {
    ev.preventDefault();
    try {
      await api(`/businesses/${businessId}/guest-lists/${list.id}/entries`, { method: "POST", body: JSON.stringify({ name: adding.name.trim(), plus: adding.plus }) });
      setAdding({ name: "", plus: 0 });
      onChange();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }
  return (
    <div className="mt-2">
      {on.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {on.map((e) => <GuestRow key={e.id} e={e} onArrive={(n) => arrive(e, n)} />)}
        </ul>
      )}
      <form onSubmit={add} className="mt-2 flex gap-2">
        <input value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} placeholder="Add a name" aria-label="Add a name" className={inputClass} />
        <select value={adding.plus} onChange={(e) => setAdding({ ...adding, plus: Number(e.target.value) })} aria-label="Plus-ones" className={`w-auto ${inputClass}`}>
          {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i === 0 ? "No plus-one" : `+${i}`}</option>)}
        </select>
        <Button type="submit" variant="secondary" disabled={!adding.name.trim()}>Add</Button>
      </form>
      <ErrorNote>{err}</ErrorNote>
    </div>
  );
}

export function GuestRow({ e, onArrive, listName }: { e: GuestEntry; onArrive: (n: number) => void; listName?: string }) {
  const party = 1 + e.plus;
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <span className="min-w-0 flex-1">
        <span className={`font-medium ${e.arrived ? "text-emerald-700" : "text-slate-900"}`}>{e.name}</span>
        <span className="text-slate-500">{e.plus ? ` +${e.plus}` : ""}{listName ? ` · ${listName}` : ""}{e.added_by === "promoter" ? " · promoter" : ""}</span>
      </span>
      {e.arrived ? (
        <>
          <span className="text-xs font-semibold text-emerald-700">✓ {e.arrived}/{party} in</span>
          {e.arrived < party && <button onClick={() => onArrive(e.arrived + 1)} className="rounded-md px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-300">+1</button>}
          <button onClick={() => onArrive(0)} className="text-xs text-slate-400 hover:text-slate-700">Undo</button>
        </>
      ) : (
        <span className="flex gap-1">
          {Array.from({ length: party }, (_, i) => party - i).map((n) => (
            <button key={n} onClick={() => onArrive(n)} className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500">
              {party === 1 ? "Check in" : n === party ? `All ${n} in` : `${n} in`}
            </button>
          )).slice(0, 3)}
        </span>
      )}
    </li>
  );
}

