"use client";

import { useState } from "react";
import { type NewProfile, type Profile, type ProfileConfig, ProfileFields } from "@/components/shop/profile-picker";
import { Button, Card, ErrorNote } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

const KINDS: [ProfileConfig["kind"], string][] = [[null, "Off"], ["pet", "Pets"], ["vehicle", "Vehicles"], ["child", "Children"], ["student", "Students"]];

/** Bookings settings: which profiles customers add when booking (pet care: pets; auto: vehicles...). */
export function ProfileSettingsCard({ businessId }: { businessId: string }) {
  const { data, setData } = useApi<ProfileConfig>(`/businesses/${businessId}/profiles/settings`);
  const [error, setError] = useState<string>();
  if (!data) return null;
  async function save(kind: ProfileConfig["kind"], required: boolean) {
    setError(undefined);
    try {
      setData(await api<ProfileConfig>(`/businesses/${businessId}/profiles/settings`, { method: "PUT", body: JSON.stringify({ kind, required }) }));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Card title="Customer profiles" description="What a booking is for: customers add their pet, vehicle, child or student once and pick it next time. Your team sees it on the schedule.">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {KINDS.map(([k, l]) => (
          <button key={l} onClick={() => save(k, data.required || !!k)}
            className={`rounded-full px-3 py-1 font-medium ring-1 ${data.kind === k ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200"}`}>{l}</button>
        ))}
        {data.kind && (
          <label className="ml-2 flex items-center gap-1.5 text-slate-700">
            <input type="checkbox" checked={data.required} onChange={(e) => save(data.kind, e.target.checked)} /> Required to book
          </label>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}

/** In the customer book: this person's pets / vehicles / children, editable by the team. */
export function PersonProfiles({ businessId, email }: { businessId: string; email: string }) {
  const { data: config } = useApi<ProfileConfig>(`/businesses/${businessId}/profiles/settings`);
  const { data: list, reload } = useApi<Profile[]>(`/businesses/${businessId}/profiles?email=${encodeURIComponent(email)}`);
  const [editing, setEditing] = useState<Profile | "new">();
  const [draft, setDraft] = useState<NewProfile>({ name: "", details: {} });
  const [error, setError] = useState<string>();
  if (!config?.kind || !list) return null;

  function open(p: Profile | "new") {
    setEditing(p);
    setDraft(p === "new" ? { name: "", details: {} } : { name: p.name, details: Object.fromEntries(Object.entries(p.details).map(([k, v]) => [k, String(v)])) });
  }
  async function save() {
    setError(undefined);
    try {
      if (editing === "new") await api(`/businesses/${businessId}/profiles`, { method: "POST", body: JSON.stringify({ ...draft, email }) });
      else if (editing) await api(`/businesses/${businessId}/profiles/${editing.id}`, { method: "PUT", body: JSON.stringify(draft) });
      setEditing(undefined);
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-900">{config.plural}</h3>
      {list.length === 0 && !editing && <p className="mt-1 text-sm text-slate-500">None yet.</p>}
      <ul className="mt-1 space-y-1">
        {list.map((p) => (
          <li key={p.id} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate text-slate-800">{p.summary}</span>
            <button onClick={() => open(p)} className="text-xs font-medium text-indigo-600">Edit</button>
          </li>
        ))}
      </ul>
      {editing ? (
        <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3">
          <ProfileFields config={config} value={draft} onChange={setDraft} />
          <div className="flex gap-2">
            <Button onClick={save}>Save</Button>
            <Button variant="secondary" onClick={() => setEditing(undefined)}>Cancel</Button>
          </div>
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : <button onClick={() => open("new")} className="mt-1 text-xs font-medium text-indigo-600">+ Add {config.label?.toLowerCase()}</button>}
    </div>
  );
}
