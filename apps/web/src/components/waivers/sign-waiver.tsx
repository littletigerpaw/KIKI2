"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { shopApi } from "@/lib/shop-api";
import { SignaturePad } from "./signature-pad";

interface Question { id: string; label: string; type: "text" | "long_text" | "yes_no" | "checkbox" | "date" | "choice"; required: boolean; options: string[] }
interface Form { id: string; name: string; kind: string; body: string; questions: Question[]; ask_age: boolean }
interface Page { store: string; label: string | null; needed: number | null; signed: number; signers: string[]; forms: Form[] }

const isMinor = (dob: string) => {
  if (!dob) return false;
  const d = new Date(`${dob}T12:00:00`);
  const t = new Date();
  return t.getFullYear() - d.getFullYear() - (t.getMonth() < d.getMonth() || (t.getMonth() === d.getMonth() && t.getDate() < d.getDate()) ? 1 : 0) < 18;
};

/** Sign the forms: for a booking (`token`, everyone in the group signs) or a walk-in form (`formId`). */
export function SignWaiver({ host, token, formId }: { host: string; token?: string; formId?: string }) {
  const path = token ? `/waivers/${encodeURIComponent(token)}` : `/waiver-forms/${formId}`;
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState<string>();
  const [v, setV] = useState({ name: "", email: "", dob: "", guardian: "", signed_name: "" });
  const [answers, setAnswers] = useState<Record<string, Record<string, unknown>>>({});
  const [agree, setAgree] = useState(false);
  const [png, setPng] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string>();
  const load = useCallback(() => shopApi<Page>(host, path).then(setPage, (e: Error) => setError(e.message)), [host, path]);

  useEffect(() => {
    load();
  }, [load]);

  const askAge = page?.forms.some((f) => f.ask_age) ?? false;
  const minor = askAge && isMinor(v.dob);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!png) return setError("Please draw your signature");
    setBusy(true);
    setError(undefined);
    try {
      const body = {
        participant_name: v.name, participant_email: v.email || null, participant_dob: v.dob || null, guardian_name: minor ? v.guardian : null,
        answers, agree, signed_name: minor ? v.guardian : v.signed_name || v.name, signature_png: png,
      };
      const next = await shopApi<Page | { signed: true }>(host, path, { method: "POST", body: JSON.stringify(body) });
      setDone(v.name.split(" ")[0]);
      if ("forms" in next) setPage(next);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  function another() {
    setDone(undefined);
    setV({ name: "", email: "", dob: "", guardian: "", signed_name: "" });
    setAnswers({});
    setAgree(false);
    setPng("");
  }

  if (!page) return error ? <div className="mx-auto max-w-xl px-6 py-24"><ErrorNote>{error}</ErrorNote></div> : <Loading />;
  const everyone = page.needed !== null && page.signed >= page.needed;
  if (done || everyone) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center">
        <p className="text-4xl">✍️</p>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">{done ? `Thanks, ${done}! You're all signed.` : "Everyone has signed."}</h1>
        {page.needed !== null && <p className="mt-2 text-slate-600">{page.signed} of {page.needed} {page.needed === 1 ? "person has" : "people have"} signed{page.signers.length ? `: ${page.signers.join(", ")}` : ""}.</p>}
        {!everyone && <button onClick={another} className="mt-6 rounded-lg bg-[var(--store)] px-5 py-2.5 font-semibold text-white">Sign for the next person</button>}
        {page.needed !== null && !everyone && <p className="mt-3 text-sm text-slate-500">Or share this page&apos;s link with them so they can sign on their own phone.</p>}
        {page.needed === null && <button onClick={another} className="mt-6 text-sm font-semibold text-[var(--store)]">Sign for someone else</button>}
      </div>
    );
  }

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const answer = (form: string, q: string, value: unknown) => setAnswers({ ...answers, [form]: { ...answers[form], [q]: value } });
  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-6 px-6 py-10">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{page.forms.length === 1 ? page.forms[0].name : "Please sign before you arrive"}</h1>
        <p className="mt-1 text-slate-500">{page.store}{page.label ? ` · ${page.label}` : ""}</p>
        {page.needed !== null && page.needed > 1 && (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
            Each person in the group signs once ({page.signed} of {page.needed} done{page.signers.length ? `: ${page.signers.join(", ")}` : ""}). Share this page&apos;s link with the others.
          </p>
        )}
      </div>

      <section className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">Participant&apos;s full name<input required minLength={2} maxLength={120} value={v.name} onChange={set("name")} className={`mt-1 ${inputClass}`} /></label>
        <label className="block text-sm font-medium text-slate-700">Email (optional)<input type="email" value={v.email} onChange={set("email")} className={`mt-1 ${inputClass}`} /></label>
        {askAge && <label className="block text-sm font-medium text-slate-700">Date of birth<input required type="date" value={v.dob} onChange={set("dob")} className={`mt-1 ${inputClass}`} /></label>}
        {minor && <label className="block text-sm font-medium text-slate-700">Parent or guardian&apos;s full name<input required minLength={2} maxLength={120} value={v.guardian} onChange={set("guardian")} className={`mt-1 ${inputClass}`} /></label>}
      </section>
      {minor && <p className="-mt-3 text-sm text-amber-700">The participant is under 18, so a parent or guardian signs for them.</p>}

      {page.forms.map((f) => (
        <section key={f.id} className="space-y-4 rounded-2xl p-5 ring-1 ring-slate-200">
          {page.forms.length > 1 && <h2 className="font-semibold text-slate-900">{f.name}</h2>}
          {f.body && <div className="max-h-72 overflow-y-auto rounded-lg bg-slate-50 p-4 text-sm leading-relaxed whitespace-pre-line text-slate-700">{f.body}</div>}
          {f.questions.map((q) => (
            <div key={q.id} className="text-sm">
              <p className="font-medium text-slate-700">{q.label}{q.required && <span className="text-red-500"> *</span>}</p>
              {q.type === "yes_no" ? (
                <div className="mt-1 flex gap-4">
                  {[["Yes", true], ["No", false]].map(([label, val]) => (
                    <label key={String(label)} className="flex items-center gap-1.5"><input type="radio" name={`${f.id}-${q.id}`} required={q.required} checked={answers[f.id]?.[q.id] === val} onChange={() => answer(f.id, q.id, val)} />{label as string}</label>
                  ))}
                </div>
              ) : q.type === "checkbox" ? (
                <label className="mt-1 flex items-center gap-2"><input type="checkbox" required={q.required} checked={!!answers[f.id]?.[q.id]} onChange={(e) => answer(f.id, q.id, e.target.checked)} /> Yes</label>
              ) : q.type === "choice" ? (
                <select required={q.required} value={String(answers[f.id]?.[q.id] ?? "")} onChange={(e) => answer(f.id, q.id, e.target.value)} className={`mt-1 ${inputClass}`}>
                  <option value="">Choose…</option>{q.options.map((o) => <option key={o}>{o}</option>)}
                </select>
              ) : q.type === "long_text" ? (
                <textarea rows={3} required={q.required} maxLength={2000} value={String(answers[f.id]?.[q.id] ?? "")} onChange={(e) => answer(f.id, q.id, e.target.value)} className={`mt-1 ${inputClass}`} />
              ) : (
                <input type={q.type === "date" ? "date" : "text"} required={q.required} maxLength={2000} value={String(answers[f.id]?.[q.id] ?? "")} onChange={(e) => answer(f.id, q.id, e.target.value)} className={`mt-1 ${inputClass}`} />
              )}
            </div>
          ))}
        </section>
      ))}

      <section className="space-y-3">
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" />
          <span>I have read and agree to the above{minor ? ` on behalf of ${v.name || "the participant"}` : ""}. I understand this is a legal electronic signature.</span>
        </label>
        {!minor && <label className="block text-sm font-medium text-slate-700">Type your full name to sign<input required minLength={2} maxLength={120} value={v.signed_name || v.name} onChange={set("signed_name")} className={`mt-1 italic ${inputClass}`} /></label>}
        <div><p className="mb-1 text-sm font-medium text-slate-700">{minor ? "Parent or guardian's signature" : "Your signature"}</p><SignaturePad onChange={setPng} /></div>
      </section>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">{busy ? "Signing…" : "Sign"}</button>
      <p className="text-center text-xs text-slate-400">The date, time and device are recorded with your signature.</p>
    </form>
  );
}
