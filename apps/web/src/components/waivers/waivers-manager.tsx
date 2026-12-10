"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

type QType = "text" | "long_text" | "yes_no" | "checkbox" | "date" | "choice";
interface Question { id: string; label: string; type: QType; required: boolean; options: string[] }
interface Rule { kind: "tour" | "event" | "service" | "plan" | "rental"; id: string | null }
interface Form { id: string; name: string; kind: "waiver" | "intake"; body: string; questions: Question[]; ask_age: boolean; applies_to: Rule[]; active: boolean; version: number; signed: number }
interface Option { kind: Rule["kind"]; id: string; name: string }
interface Pending { label: string; name: string; email: string; starts_at: string | null; needed: number; signed: number; url: string }
interface Signed { id: string; template_name: string; participant_name: string; participant_email: string | null; guardian_name: string | null; label: string | null; signed_at: string }
interface Detail extends Signed { template_version: number; body: string; answers: { label: string; answer: unknown }[]; participant_dob: string | null; signed_name: string; signature_png: string; ip_address: string | null; user_agent: string | null }

const KINDS: [Rule["kind"], string][] = [["tour", "tours"], ["event", "events"], ["service", "services"], ["plan", "membership plans"], ["rental", "rentals"]];
const TYPES: [QType, string][] = [["text", "Short answer"], ["long_text", "Paragraph"], ["yes_no", "Yes / No"], ["checkbox", "Checkbox"], ["date", "Date"], ["choice", "Choose one"]];
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function WaiversManager({ businessId, storeHost, manager }: { businessId: string; storeHost: string; manager: boolean }) {
  const [tab, setTab] = useState<"forms" | "waiting" | "signed">("forms");
  return (
    <div className="space-y-6">
      <div className="flex w-fit gap-1 rounded-lg bg-slate-200/70 p-1 text-sm font-semibold">
        {([["forms", "Forms"], ["waiting", "Waiting to sign"], ["signed", "Signed"]] as const).map(([v, label]) => (
          <button key={v} onClick={() => setTab(v)} className={`rounded-md px-4 py-1.5 ${tab === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>{label}</button>
        ))}
      </div>
      {tab === "forms" && <Forms businessId={businessId} storeHost={storeHost} manager={manager} />}
      {tab === "waiting" && <Waiting businessId={businessId} />}
      {tab === "signed" && <SignedList businessId={businessId} />}
    </div>
  );
}

function storeLink(host: string, path: string) {
  const port = typeof window !== "undefined" && window.location.port ? `:${window.location.port}` : "";
  return `${typeof window !== "undefined" ? window.location.protocol : "https:"}//${host}${port}${path}`;
}

function Forms({ businessId, storeHost, manager }: { businessId: string; storeHost: string; manager: boolean }) {
  const { data, error, reload } = useApi<Form[]>(`/businesses/${businessId}/waiver-forms`);
  const { data: options } = useApi<Option[]>(`/businesses/${businessId}/waiver-options`);
  const [editing, setEditing] = useState<Form | "new" | null>(null);
  const [copied, setCopied] = useState<string>();

  if (editing) return <FormEditor businessId={businessId} form={editing === "new" ? undefined : editing} options={options ?? []} onDone={() => { setEditing(null); reload(); }} />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  const describe = (rules: Rule[]) => rules.length === 0 ? "Not attached to anything yet (walk-in link only)" : rules.map((r) => r.id ? options?.find((o) => o.id === r.id)?.name ?? "1 item" : `all ${KINDS.find(([k]) => k === r.kind)?.[1]}`).join(", ");
  return (
    <Card title="Waivers & forms" description="Liability waivers and intake forms customers sign online before they arrive. Attach each one to the tours, events, services or membership plans that need it."
      action={manager && <Button onClick={() => setEditing("new")}>New form</Button>}>
      {data.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No forms yet. Start with a liability waiver for your activities, or an intake form for appointments.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-slate-900">{f.name} {!f.active && <span className="ml-1 rounded bg-slate-100 px-1.5 text-xs text-slate-500">Off</span>}</span>
                <span className="block text-sm text-slate-500">{f.kind === "intake" ? "Intake form" : "Waiver"} · for {describe(f.applies_to)} · {f.signed} signed</span>
              </span>
              <button onClick={() => { navigator.clipboard.writeText(storeLink(storeHost, `/form/${f.id}`)); setCopied(f.id); }} className="text-sm text-slate-500 hover:text-slate-800">
                {copied === f.id ? "Link copied" : "Copy walk-in link"}
              </button>
              {manager && <button onClick={() => setEditing(f)} className="text-sm font-medium text-indigo-600">Edit</button>}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-slate-500">The walk-in link works for anyone, e.g. on a tablet at the front desk or as a QR code by the door.</p>
    </Card>
  );
}

function FormEditor({ businessId, form, options, onDone }: { businessId: string; form?: Form; options: Option[]; onDone: () => void }) {
  const [v, setV] = useState({ name: form?.name ?? "", kind: form?.kind ?? "waiver", body: form?.body ?? "", ask_age: form?.ask_age ?? true, active: form?.active ?? true });
  const [questions, setQuestions] = useState<(Question & { optionsText?: string })[]>(form?.questions.map((q) => ({ ...q, optionsText: q.options.join(", ") })) ?? []);
  const [rules, setRules] = useState<Rule[]>(form?.applies_to ?? []);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const has = (kind: Rule["kind"], id: string | null) => rules.some((r) => r.kind === kind && r.id === id);
  const toggle = (kind: Rule["kind"], id: string | null) => setRules(has(kind, id) ? rules.filter((r) => !(r.kind === kind && r.id === id)) : [...rules.filter((r) => id === null ? r.kind !== kind : true), { kind, id }]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const body = {
      ...v, applies_to: rules,
      questions: questions.filter((q) => q.label.trim()).map((q, i) => ({
        id: q.id || `q${i + 1}`, label: q.label, type: q.type, required: q.required,
        options: q.type === "choice" ? (q.optionsText ?? "").split(",").map((o) => o.trim()).filter(Boolean) : [],
      })),
    };
    try {
      await api(`/businesses/${businessId}/waiver-forms${form ? `/${form.id}` : ""}`, { method: form ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!form || !(await confirmAction(`Delete ${form.name}?`))) return;
    try {
      await api(`/businesses/${businessId}/waiver-forms/${form.id}`, { method: "DELETE" });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={onDone} className="text-sm text-slate-500 hover:text-slate-800">← All forms</button>
      <Card title={form ? "Edit form" : "New form"}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
            <label className={label}>Name<input required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Kayak liability waiver" className={`mt-1 ${inputClass}`} /></label>
            <label className={label}>Type
              <select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as Form["kind"] })} className={`mt-1 ${inputClass}`}><option value="waiver">Waiver</option><option value="intake">Intake form</option></select>
            </label>
          </div>
          <label className={label}>Agreement text
            <textarea rows={10} maxLength={50000} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} placeholder="Paste your waiver or terms here." className={`mt-1 ${inputClass}`} />
            <span className="mt-1 block text-xs font-normal text-slate-500">Use your own wording, ideally reviewed by a lawyer for your state and activity. Changing it later makes a new version; people who already signed keep the version they agreed to.</span>
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={v.ask_age} onChange={(e) => setV({ ...v, ask_age: e.target.checked })} /> Ask for date of birth (a parent or guardian signs for anyone under 18)</label>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> In use</label>
        </div>
      </Card>
      <Card title="Questions" description="Optional: medical conditions, emergency contact, experience level, allergies…">
        <div className="space-y-3">
          {questions.map((q, i) => (
            <div key={i} className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_150px_auto_auto]">
              <input value={q.label} onChange={(e) => setQuestions(questions.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} placeholder="Question" aria-label="Question" className="rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
              <select value={q.type} onChange={(e) => setQuestions(questions.map((x, j) => j === i ? { ...x, type: e.target.value as QType } : x))} aria-label="Answer type" className="rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300">
                {TYPES.map(([t, name]) => <option key={t} value={t}>{name}</option>)}
              </select>
              <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={q.required} onChange={(e) => setQuestions(questions.map((x, j) => j === i ? { ...x, required: e.target.checked } : x))} /> Required</label>
              <button type="button" onClick={() => setQuestions(questions.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove question">✕</button>
              {q.type === "choice" && <input value={q.optionsText ?? ""} onChange={(e) => setQuestions(questions.map((x, j) => j === i ? { ...x, optionsText: e.target.value } : x))} placeholder="Options, separated by commas" aria-label="Options" className="rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300 sm:col-span-4" />}
            </div>
          ))}
          <button type="button" onClick={() => setQuestions([...questions, { id: "", label: "", type: "text", required: false, options: [] }])} className="text-sm font-semibold text-indigo-600">+ Add a question</button>
        </div>
      </Card>
      <Card title="Who signs it" description="Customers who book these get the signing link right away.">
        <div className="grid gap-4 sm:grid-cols-2">
          {KINDS.map(([kind, plural]) => {
            const items = options.filter((o) => o.kind === kind);
            if (!items.length) return null;
            return (
              <div key={kind} className="text-sm">
                <label className="flex items-center gap-2 font-medium text-slate-800"><input type="checkbox" checked={has(kind, null)} onChange={() => toggle(kind, null)} /> All {plural}</label>
                {!has(kind, null) && (
                  <div className="mt-1 ml-6 space-y-1">
                    {items.map((o) => <label key={o.id} className="flex items-center gap-2 text-slate-600"><input type="checkbox" checked={has(kind, o.id)} onChange={() => toggle(kind, o.id)} /> {o.name}</label>)}
                  </div>
                )}
              </div>
            );
          })}
          {options.length === 0 && <p className="text-sm text-slate-500">Add tours, events, services or membership plans first; you can still use the walk-in link.</p>}
        </div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save form"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        {form && <button type="button" onClick={remove} className="ml-auto text-sm text-slate-400 hover:text-red-600">Delete form</button>}
      </div>
    </form>
  );
}

function Waiting({ businessId }: { businessId: string }) {
  const { data, error } = useApi<Pending[]>(`/businesses/${businessId}/waiver-pending`);
  const [copied, setCopied] = useState<string>();
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  return (
    <Card title="Waiting to sign" description="Upcoming bookings where someone hasn't signed yet. They were emailed the link when they booked.">
      {data.length === 0 ? <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">Everyone coming up has signed. 🎉</p> : (
        <ul className="divide-y divide-slate-100">
          {data.map((p) => (
            <li key={p.url} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{p.name}</span><span className="block text-slate-500">{p.label} · {p.email}</span></span>
              <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">{p.signed}/{p.needed} signed</span>
              <button onClick={() => { navigator.clipboard.writeText(p.url); setCopied(p.url); }} className="text-indigo-600">{copied === p.url ? "Copied" : "Copy link"}</button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function SignedList({ businessId }: { businessId: string }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data, error } = useApi<Signed[]>(`/businesses/${businessId}/waiver-signatures${search ? `?q=${encodeURIComponent(search)}` : ""}`);
  const [open, setOpen] = useState<string>();
  if (open) return <SignedDetail businessId={businessId} id={open} onBack={() => setOpen(undefined)} />;
  return (
    <Card title="Signed forms">
      <form onSubmit={(e) => { e.preventDefault(); setSearch(q); }} className="mb-4 flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email" aria-label="Search signed forms" className={`max-w-sm ${inputClass}`} />
        <Button type="submit" variant="secondary">Search</Button>
      </form>
      <ErrorNote>{error}</ErrorNote>
      {!data ? <Loading /> : data.length === 0 ? <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No signed forms{search ? " match" : " yet"}.</p> : (
        <ul className="divide-y divide-slate-100">
          {data.map((s) => (
            <li key={s.id}><button onClick={() => setOpen(s.id)} className="flex w-full flex-wrap items-center gap-3 py-2.5 text-left text-sm hover:bg-slate-50">
              <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{s.participant_name}{s.guardian_name && <span className="font-normal text-slate-500"> (signed by {s.guardian_name})</span>}</span>
                <span className="block text-slate-500">{s.template_name}{s.label ? ` · ${s.label}` : " · walk-in"}</span></span>
              <span className="text-xs text-slate-500">{when(s.signed_at)}</span>
            </button></li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function SignedDetail({ businessId, id, onBack }: { businessId: string; id: string; onBack: () => void }) {
  const { data: s, error } = useApi<Detail>(`/businesses/${businessId}/waiver-signatures/${id}`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!s) return <Loading />;
  return (
    <div className="space-y-4">
      <div className="flex justify-between print:hidden"><button onClick={onBack} className="text-sm text-slate-500 hover:text-slate-800">← Signed forms</button><Button variant="secondary" onClick={() => window.print()}>Print</Button></div>
      <article className="rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-xl font-bold text-slate-900">{s.template_name} <span className="text-sm font-normal text-slate-500">(version {s.template_version})</span></h2>
        {s.label && <p className="text-sm text-slate-500">For {s.label}</p>}
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-500">Participant</dt><dd className="font-medium">{s.participant_name}{s.participant_dob ? `, born ${s.participant_dob}` : ""}</dd></div>
          {s.participant_email && <div><dt className="text-slate-500">Email</dt><dd>{s.participant_email}</dd></div>}
          {s.guardian_name && <div><dt className="text-slate-500">Signed by parent/guardian</dt><dd className="font-medium">{s.guardian_name}</dd></div>}
        </dl>
        {s.body && <div className="mt-6 rounded-lg bg-slate-50 p-4 text-sm whitespace-pre-line text-slate-700">{s.body}</div>}
        {s.answers.length > 0 && (
          <dl className="mt-6 space-y-2 text-sm">
            {s.answers.map((a, i) => <div key={i}><dt className="text-slate-500">{a.label}</dt><dd className="font-medium text-slate-900">{a.answer === true ? "Yes" : a.answer === false ? "No" : a.answer ? String(a.answer) : "—"}</dd></div>)}
          </dl>
        )}
        <div className="mt-8 border-t border-slate-200 pt-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- a stored signature image, not a page asset */}
          <img src={s.signature_png} alt={`Signature of ${s.signed_name}`} className="h-24 max-w-xs" />
          <p className="text-sm">Signed “<span className="italic">{s.signed_name}</span>” on {new Date(s.signed_at).toLocaleString()}</p>
          <p className="text-xs text-slate-500">From {s.ip_address ?? "unknown address"} · {s.user_agent ?? "unknown device"}</p>
        </div>
      </article>
    </div>
  );
}
