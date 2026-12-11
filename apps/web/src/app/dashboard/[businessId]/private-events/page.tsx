"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { siteUrl } from "@/lib/industries";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface Settings { enabled: boolean; intro: string; min_guests: number; max_guests: number; notice_days: number }
interface Request {
  id: string; number: number; name: string; email: string; phone: string | null; company: string | null; occasion: string;
  event_date: string; start_time: string | null; hours: string | null; guests: number; budget_cents: number | null; message: string;
  status: "new" | "replied" | "declined"; notes: string | null; created_at: string;
  quote_id: string | null; quote_status: string | null; quote_number: number | null; booked: boolean;
}

const OCCASIONS: Record<string, string> = { birthday: "Birthday", corporate: "Company event", wedding: "Wedding or engagement", party: "Private party", other: "Something else" };
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const clock = (t: string) => new Date(`2000-01-01T${t}`).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** Private events: people asking to hire the venue, and the settings for the store's request form. */
export default function PrivateEventsPage() {
  const { business } = useBusiness();
  const manager = business.role !== "staff";
  const [state, setState] = useState<"open" | "past">("open");
  const { data, error, reload } = useApi<Request[]>(`/businesses/${business.id}/venue-hire?state=${state}`);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Private events</h1>
        <p className="text-sm text-slate-500">Requests to hire the venue: reply with a quote, take a deposit, and it&apos;s booked.</p>
      </div>
      {manager && <SettingsCard businessId={business.id} />}
      <div className="flex gap-2">
        {(["open", "past"] as const).map((k) => (
          <button key={k} onClick={() => setState(k)}
            className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${state === k ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200"}`}>
            {k === "open" ? "Upcoming" : "Past & declined"}
          </button>
        ))}
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : !data ? <Loading /> : data.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">{state === "open" ? "No requests yet." : "Nothing here."}</p>
      ) : (
        <ul className="space-y-3">{data.map((r) => <RequestCard key={r.id} businessId={business.id} r={r} manager={manager} onChange={reload} />)}</ul>
      )}
    </div>
  );
}

function RequestCard({ businessId, r, manager, onChange }: { businessId: string; r: Request; manager: boolean; onChange: () => void }) {
  const router = useRouter();
  const [notes, setNotes] = useState(r.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const badge = r.booked ? ["Booked", "bg-emerald-50 text-emerald-700"] : r.status === "declined" ? ["Declined", "bg-slate-100 text-slate-500"]
    : r.quote_id ? [`Quote ${r.quote_status ?? ""}`, "bg-indigo-50 text-indigo-700"] : ["New", "bg-amber-50 text-amber-800"];

  async function call(path: string, method: string, body?: object) {
    setBusy(true);
    setErr(undefined);
    try {
      const out = await api<Request>(`/businesses/${businessId}/venue-hire/${r.id}${path}`, { method, body: body ? JSON.stringify(body) : undefined });
      return out;
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function quote() {
    const out = await call("/quote", "POST");
    if (out?.quote_id) router.push(`/dashboard/${businessId}/invoices?open=${out.quote_id}`);
  }

  return (
    <li className="rounded-xl bg-white p-4 text-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900">{day(r.event_date)}{r.start_time ? ` · ${clock(r.start_time)}` : ""}{r.hours ? ` · ${Number(r.hours)} h` : ""} · {r.guests} guests</p>
          <p className="text-slate-600">#{r.number} {OCCASIONS[r.occasion]} · {r.name}{r.company ? ` (${r.company})` : ""} · <a href={`mailto:${r.email}`} className="text-indigo-600">{r.email}</a>{r.phone ? ` · ${r.phone}` : ""}</p>
          {r.budget_cents != null && <p className="text-slate-600">Budget: {money(r.budget_cents)}</p>}
          {r.message && <p className="mt-1 whitespace-pre-wrap text-slate-700">“{r.message}”</p>}
        </div>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${badge[1]}`}>{badge[0]}</span>
      </div>
      {manager && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {r.quote_id ? (
            <Link href={`/dashboard/${businessId}/invoices?open=${r.quote_id}`} className="rounded-lg bg-white px-3 py-1.5 font-medium text-slate-700 ring-1 ring-slate-300">Open quote #{r.quote_number}</Link>
          ) : r.status !== "declined" && <Button disabled={busy} onClick={quote}>Make a quote</Button>}
          {r.status !== "declined" && !r.booked && (
            <button disabled={busy} onClick={async () => { if (await confirmAction(`Decline ${r.name}'s request? (Reply to them by email if you'd like to explain.)`)) { await call("", "PATCH", { status: "declined" }); onChange(); } }}
              className="text-xs font-medium text-slate-400 hover:text-rose-600">Decline</button>
          )}
          <input value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={async () => { if (notes !== (r.notes ?? "")) { await call("", "PATCH", { notes }); onChange(); } }}
            placeholder="Team notes (private)" aria-label="Notes" className="ml-auto w-64 rounded-md border-0 px-2 py-1 text-xs ring-1 ring-slate-300" />
        </div>
      )}
      <ErrorNote>{err}</ErrorNote>
    </li>
  );
}

function SettingsCard({ businessId }: { businessId: string }) {
  const { business } = useBusiness();
  const { data, setData } = useApi<Settings>(`/businesses/${businessId}/venue-hire/settings`);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string>();
  if (!data) return null;
  const address = business.domains.find((d) => d.is_primary)?.hostname ?? business.domains[0]?.hostname ?? "";

  async function save(next: Settings) {
    setErr(undefined);
    setSaved(false);
    try {
      setData(await api<Settings>(`/businesses/${businessId}/venue-hire/settings`, { method: "PUT", body: JSON.stringify(next) }));
      setSaved(true);
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  const num = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => setData({ ...data, [k]: Number(e.target.value) || 0 });

  return (
    <Card title="Request form on your store">
      <div className="space-y-3 text-sm">
        <label className="flex items-center gap-2 font-medium text-slate-800">
          <input type="checkbox" checked={data.enabled} onChange={(e) => save({ ...data, enabled: e.target.checked })} />
          Let people ask to hire the venue {data.enabled && address && <a href={`${siteUrl(address)}/private-events`} target="_blank" rel="noreferrer" className="font-normal text-indigo-600">(see the page ↗)</a>}
        </label>
        <textarea value={data.intro} onChange={(e) => setData({ ...data, intro: e.target.value })} rows={2} maxLength={600} aria-label="Intro" className={inputClass} />
        <div className="flex flex-wrap items-center gap-2 text-slate-600">
          Groups of <input type="number" min={1} value={data.min_guests} onChange={num("min_guests")} className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
          to <input type="number" min={1} value={data.max_guests} onChange={num("max_guests")} className="w-24 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
          guests, at least <input type="number" min={0} value={data.notice_days} onChange={num("notice_days")} className="w-16 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" /> days ahead
        </div>
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={() => save(data)}>Save</Button>
          {saved && <span className="text-xs text-emerald-700">Saved.</span>}
        </div>
        <ErrorNote>{err}</ErrorNote>
      </div>
    </Card>
  );
}
