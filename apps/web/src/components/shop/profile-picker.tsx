"use client";

import { useEffect, useState } from "react";
import { inputClass } from "@/components/ui";
import { shopApi } from "@/lib/shop-api";

export interface ProfileField { id: string; label: string; type: "text" | "long_text" | "date" | "number" | "choice"; options: string[] }
export interface ProfileConfig { kind: "pet" | "vehicle" | "child" | "student" | null; required: boolean; label: string | null; plural: string | null; name_label: string | null; fields: ProfileField[] }
export interface Profile { id: string; kind: string; name: string; details: Record<string, string | number>; summary: string; email: string }
export interface NewProfile { name: string; details: Record<string, string> }

/** What the booking says about its profile: one of theirs, a new one, or none. */
export type ProfileChoice = { profile_id: string } | { new_profile: NewProfile } | null;

/** The fields for a pet, vehicle, child or student (shared by the store and the dashboard). */
export function ProfileFields({ config, value, onChange }: { config: ProfileConfig; value: NewProfile; onChange: (v: NewProfile) => void }) {
  const set = (id: string, v: string) => onChange({ ...value, details: { ...value.details, [id]: v } });
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-sm text-slate-700 sm:col-span-2">{config.name_label}
        <input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} maxLength={120} required={config.kind !== "vehicle"} className={`mt-1 ${inputClass}`} />
      </label>
      {config.fields.map((f) => (
        <label key={f.id} className={`text-sm text-slate-700 ${f.type === "long_text" ? "sm:col-span-2" : ""}`}>{f.label}
          {f.type === "choice" ? (
            <select value={value.details[f.id] ?? ""} onChange={(e) => set(f.id, e.target.value)} className={`mt-1 ${inputClass}`}>
              <option value="">–</option>
              {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : f.type === "long_text" ? (
            <textarea rows={2} value={value.details[f.id] ?? ""} onChange={(e) => set(f.id, e.target.value)} className={`mt-1 ${inputClass}`} />
          ) : (
            <input type={f.type === "date" ? "date" : f.type === "number" ? "number" : "text"} value={value.details[f.id] ?? ""} onChange={(e) => set(f.id, e.target.value)} className={`mt-1 ${inputClass}`} />
          )}
        </label>
      ))}
    </div>
  );
}

/** In the store's booking flow: "Which pet is this for?" Signed-in customers pick a saved one or add one. */
export function ProfilePicker({ host, customer, onChange }: { host: string; customer: string | null | undefined; onChange: (c: ProfileChoice, ok: boolean, size: string | null) => void }) {
  const [config, setConfig] = useState<ProfileConfig | null>();
  const [saved, setSaved] = useState<Profile[]>([]);
  const [picked, setPicked] = useState<string>("new");
  const [draft, setDraft] = useState<NewProfile>({ name: "", details: {} });

  useEffect(() => {
    shopApi<ProfileConfig>(host, "/profiles/config").then(setConfig, () => setConfig(null));
  }, [host]);
  useEffect(() => {
    if (!customer || !config?.kind) return;
    shopApi<Profile[]>(host, "/profiles", { customer }).then((list) => {
      setSaved(list);
      if (list.length) setPicked(list[0].id);
    }, () => {});
  }, [host, customer, config?.kind]);

  // Tell the booking form what's chosen, and whether it's enough to book.
  useEffect(() => {
    if (!config?.kind) return onChange(null, true, null);
    if (picked !== "new") return onChange({ profile_id: picked }, true, String(saved.find((p) => p.id === picked)?.details.size ?? "") || null);
    const filled = draft.name.trim() !== "" || (config.kind === "vehicle" && Object.values(draft.details).some((v) => v));
    onChange(filled ? { new_profile: draft } : null, filled || !config.required, draft.details.size || null);
    // onChange is the parent's setter; only re-run when the choice changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, picked, draft, saved]);

  if (!config?.kind) return null;
  const word = config.label!.toLowerCase();
  return (
    <section>
      <h2 className="font-semibold text-slate-900">Which {word} is this for?{!config.required && <span className="font-normal text-slate-500"> (optional)</span>}</h2>
      {saved.length > 0 && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {saved.map((p) => (
            <button key={p.id} type="button" onClick={() => setPicked(p.id)}
              className={`rounded-lg p-3 text-left text-sm ring-1 ${picked === p.id ? "ring-2 ring-[var(--store)]" : "ring-slate-200 hover:ring-slate-300"}`}>
              <span className="block font-medium text-slate-900">{p.name}</span>
              <span className="block truncate text-xs text-slate-500">{p.summary}</span>
            </button>
          ))}
          <button type="button" onClick={() => setPicked("new")}
            className={`rounded-lg p-3 text-left text-sm ring-1 ${picked === "new" ? "ring-2 ring-[var(--store)]" : "ring-slate-200 hover:ring-slate-300"}`}>
            + Add another {word}
          </button>
        </div>
      )}
      {picked === "new" && (
        <div className="mt-3 rounded-lg bg-slate-50 p-3">
          <ProfileFields config={config} value={draft} onChange={setDraft} />
          {customer && <p className="mt-2 text-xs text-slate-500">We&apos;ll save it to your account for next time.</p>}
        </div>
      )}
    </section>
  );
}
