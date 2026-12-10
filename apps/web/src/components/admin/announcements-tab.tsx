"use client";

import { useEffect, useState } from "react";
import { ago } from "@/components/admin/errors-tab";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { useApi } from "@/lib/use-api";

type Kind = "service" | "news";
interface Audience { billing: "all" | "paying" | "trialing" | "no_plan"; plans: string[]; industries: string[]; include_suspended: boolean }
interface Reach { businesses: number; people: number; skipped: number }
interface Sent { id: string; kind: Kind; subject: string; body: string; businesses: number; recipients: number; sent_by: string; sent_at: string }

const BILLING: [Audience["billing"], string][] = [["all", "Everyone"], ["paying", "Paying"], ["trialing", "On trial"], ["no_plan", "No plan"]];
const EMPTY: Audience = { billing: "all", plans: [], industries: [], include_suspended: false };

/** Email the owners and admins of many businesses at once: service notices, or news (with unsubscribe). */
export function AnnouncementsTab() {
  const { data: history, reload } = useApi<Sent[]>("/admin/announcements");
  const { data: catalog } = useApi<{ industries: Record<string, string> }>("/catalog");
  const { data: plans } = useApi<{ plans: { key: string; name: string }[] }>("/billing/plans");
  const [kind, setKind] = useState<Kind>("news");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<Audience>(EMPTY);
  const [reach, setReach] = useState<Reach>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();

  // Who it would reach, whenever the audience or kind changes.
  useEffect(() => {
    let stale = false;
    api<Reach>(`/admin/announcements/preview?kind=${kind}`, { method: "POST", body: JSON.stringify(audience) })
      .then((r) => { if (!stale) setReach(r); })
      .catch(() => {});
    return () => { stale = true; };
  }, [audience, kind]);

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const draft = { kind, subject: subject.trim(), body: body.trim(), audience };
  const ready = subject.trim().length >= 3 && body.trim().length >= 3;

  async function test() {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ sent_to: string }>("/admin/announcements/test", { method: "POST", body: JSON.stringify(draft) });
      setNote(`Test sent to ${r.sent_to}.`);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  async function send() {
    if (!reach || !(await confirmAction(`Send "${subject.trim()}" to ${reach.people} ${reach.people === 1 ? "person" : "people"} at ${reach.businesses} businesses? This can't be undone.`, { okLabel: "Send" }))) return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<Sent>("/admin/announcements", { method: "POST", body: JSON.stringify(draft) });
      setNote(`Sent to ${r.recipients} people.`);
      setSubject("");
      setBody("");
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-xl bg-white p-5 text-sm ring-1 ring-slate-200">
        <div className="grid gap-2 sm:grid-cols-2">
          {([["news", "📣 News", "New features and tips. Has an unsubscribe link; people who unsubscribed are skipped."],
            ["service", "🛠️ Service notice", "Outages, maintenance, policy or price changes. Goes to everyone."]] as const).map(([k, title, text]) => (
            <button key={k} onClick={() => setKind(k)} className={`rounded-lg p-3 text-left ring-2 ${kind === k ? "ring-indigo-600" : "ring-slate-200 hover:ring-slate-300"}`}>
              <p className="font-semibold text-slate-900">{title}</p>
              <p className="mt-0.5 text-xs text-slate-500">{text}</p>
            </button>
          ))}
        </div>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject" maxLength={200} className={inputClass} />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} aria-label="Message" className={inputClass}
          placeholder={"Your message. Blank lines make paragraphs; links become clickable.\n\nIt's signed by KIKI and ends with a button to their dashboard."} />

        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <p className="font-medium text-slate-900">Who gets it <span className="font-normal text-slate-500">(owners and admins of matching businesses)</span></p>
          <div className="flex flex-wrap gap-1.5">
            {BILLING.map(([k, l]) => (
              <button key={k} onClick={() => setAudience({ ...audience, billing: k })}
                className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ${audience.billing === k ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200"}`}>{l}</button>
            ))}
          </div>
          {plans && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-slate-500">Plans:</span>
              {plans.plans.map((p) => (
                <label key={p.key} className="flex items-center gap-1"><input type="checkbox" checked={audience.plans.includes(p.key)} onChange={() => setAudience({ ...audience, plans: toggle(audience.plans, p.key) })} />{p.name}</label>
              ))}
              <span className="text-slate-400">(none ticked = all)</span>
            </div>
          )}
          {catalog && (
            <details className="text-xs">
              <summary className="cursor-pointer text-slate-500">Industries {audience.industries.length ? `(${audience.industries.length} picked)` : "(all)"}</summary>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                {Object.entries(catalog.industries).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={audience.industries.includes(k)} onChange={() => setAudience({ ...audience, industries: toggle(audience.industries, k) })} />{l}</label>
                ))}
              </div>
            </details>
          )}
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={audience.include_suspended} onChange={(e) => setAudience({ ...audience, include_suspended: e.target.checked })} />Include suspended businesses</label>
          <p className="text-slate-700">
            {reach ? <>Reaches <b>{reach.people}</b> {reach.people === 1 ? "person" : "people"} at <b>{reach.businesses}</b> {reach.businesses === 1 ? "business" : "businesses"}{reach.skipped ? ` (${reach.skipped} unsubscribed from news, skipped)` : ""}.</> : "Counting…"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" disabled={busy || !ready} onClick={test}>Send me a test</Button>
          <Button disabled={busy || !ready || !reach?.people} onClick={send}>Send to {reach?.people ?? "…"} people</Button>
          {note && <span className="text-xs text-emerald-700">{note}</span>}
        </div>
        <ErrorNote>{error}</ErrorNote>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-900">Sent</h2>
        {!history ? <Loading /> : history.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nothing sent yet.</p> : (
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
            {history.map((a) => (
              <li key={a.id} className="px-4 py-2.5 text-sm">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-3">
                    <span className="text-xs">{a.kind === "news" ? "📣" : "🛠️"}</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{a.subject}</span>
                    <span className="text-xs text-slate-500">{a.recipients} people · {a.businesses} businesses · {a.sent_by} · {ago(a.sent_at)}</span>
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap text-slate-700">{a.body}</p>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
