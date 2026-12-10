"use client";

import { useRef, useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { timeIn } from "@/lib/when";
import { confirmAction } from "@/lib/dialog";

interface MemberState {
  id: string; number: number; name: string; email: string; plan: string; status: string; ok: boolean; problem: string | null;
  visits_this_month: number; last_visit: string | null; checked_in_today: boolean;
}
interface Visit { member: MemberState; at: string; override: boolean }

/** The front desk: scan a member's card (or type their name, email or number) and check them in. */
export default function CheckInPage() {
  const { business } = useBusiness();
  const base = `/businesses/${business.id}/check-in`;
  const tz = business.timezone;
  const { data: today, error: todayError, setData: setToday, reload } = useApi<Visit[]>(`${base}/today`);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<MemberState[]>();
  const [done, setDone] = useState<MemberState>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const ready = () => { setQ(""); input.current?.focus(); };

  async function search(e: FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    try {
      const members = await api<MemberState[]>(`${base}/find?q=${encodeURIComponent(q.trim())}`);
      // A scanned card (one exact, active member): check them straight in.
      if (members.length === 1 && members[0].ok && !members[0].checked_in_today && /^(KIKI-M-|M|#)?\d+$/i.test(q.trim())) {
        await checkIn(members[0], false);
      } else {
        setFound(members);
      }
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function checkIn(m: MemberState, override: boolean) {
    if (!m.ok && !override) return;
    try {
      const out = await api<MemberState>(base, { method: "POST", body: JSON.stringify({ member_id: m.id, override }) });
      setDone(out);
      setFound(undefined);
      if (today) setToday([{ member: out, at: new Date().toISOString(), override }, ...today]);
      else reload();
      ready();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Member check-in</h1>
        <p className="text-sm text-slate-500">Scan the code on their member card, or type their name, email or member number.</p>
      </div>
      <form onSubmit={search} className="flex gap-2">
        <input ref={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Scan or type…" aria-label="Member"
          className="min-w-0 flex-1 rounded-xl border-0 px-4 py-4 text-lg ring-2 ring-slate-300 focus:ring-indigo-600 focus:outline-none" />
        <button type="submit" disabled={busy} className="rounded-xl bg-indigo-600 px-6 text-lg font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">Find</button>
      </form>
      <ErrorNote>{error}</ErrorNote>

      {done && (
        <div className={`flex items-center gap-4 rounded-2xl p-6 ${done.ok ? "bg-emerald-600" : "bg-amber-500"} text-white`}>
          <span className="text-5xl" aria-hidden>{done.ok ? "✓" : "!"}</span>
          <div>
            <p className="text-2xl font-bold">{done.name} is checked in</p>
            <p className="opacity-90">{done.plan} · #{done.number} · visit {done.visits_this_month} this month{done.ok ? "" : ` · ${done.problem}`}</p>
          </div>
        </div>
      )}

      {found && (found.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-slate-500">No member found. Check the spelling, or ask for their member number.</p> : (
        <ul className="space-y-3">
          {found.map((m) => (
            <li key={m.id} className={`flex flex-wrap items-center gap-4 rounded-2xl p-5 ring-2 ${m.ok ? "ring-emerald-300" : "ring-rose-300"}`}>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold text-slate-900">{m.name} <span className="text-sm font-normal text-slate-500">#{m.number}</span></p>
                <p className="text-sm text-slate-600">{m.plan} · {m.email}</p>
                <p className={`mt-1 text-sm font-semibold ${m.ok ? "text-emerald-700" : "text-rose-700"}`}>
                  {m.ok ? "✓ Active member" : `✗ ${m.problem}`}
                  <span className="font-normal text-slate-500"> · {m.visits_this_month} visits this month{m.checked_in_today ? " · already in today" : ""}</span>
                </p>
              </div>
              {m.ok ? (
                <button onClick={() => checkIn(m, false)} className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white hover:bg-emerald-500">Check in</button>
              ) : (
                <button onClick={async () => { if ((await confirmAction(`${m.name}: ${m.problem}. Let them in anyway?`))) checkIn(m, true); }}
                  className="rounded-xl px-5 py-3 font-semibold text-rose-700 ring-2 ring-rose-300 hover:bg-rose-50">Let in anyway</button>
              )}
            </li>
          ))}
        </ul>
      ))}

      <section>
        <h2 className="text-sm font-semibold text-slate-900">Today{today ? ` · ${today.length}` : ""}</h2>
        {todayError ? <ErrorNote>{todayError}</ErrorNote> : !today ? <Loading /> : today.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Nobody yet today.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
            {today.map((v, i) => (
              <li key={`${v.member.id}${v.at}${i}`} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="w-16 tabular-nums text-slate-500">{timeIn(v.at, tz)}</span>
                <span className="flex-1 font-medium text-slate-900">{v.member.name}</span>
                <span className="text-slate-500">{v.member.plan}</span>
                {v.override && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">let in</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
