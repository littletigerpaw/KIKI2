"use client";

import { useEffect, useState } from "react";
import { type NewProfile, type Profile, type ProfileConfig, ProfileFields } from "@/components/shop/profile-picker";
import { ErrorNote, Loading } from "@/components/ui";
import { confirmAction } from "@/lib/dialog";
import { shopApi } from "@/lib/shop-api";

interface SharedNote { id: string; student: string; profile_id: string | null; lesson_at: string | null; topic: string; body: string; homework: string; created_at: string }

/** Whether this store keeps pets, vehicles, children or students (the account page shows a tab if so). */
export function useProfileConfig(host: string) {
  const [config, setConfig] = useState<ProfileConfig | null>();
  useEffect(() => {
    shopApi<ProfileConfig>(host, "/profiles/config").then(setConfig, () => setConfig(null));
  }, [host]);
  return config;
}

/** The customer's pets (or vehicles, children, students): edit, add, remove, and the teacher's shared notes. */
export function MyProfiles({ host, email, config }: { host: string; email: string; config: ProfileConfig }) {
  const [list, setList] = useState<Profile[]>();
  const [notes, setNotes] = useState<SharedNote[]>([]);
  const [editing, setEditing] = useState<string | null>(null); // a profile id, or "new"
  const [draft, setDraft] = useState<NewProfile>({ name: "", details: {} });
  const [error, setError] = useState<string>();

  const load = () => shopApi<Profile[]>(host, "/profiles", { customer: email }).then(setList, () => setList([]));
  useEffect(() => {
    load();
    shopApi<SharedNote[]>(host, "/progress", { customer: email }).then(setNotes, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, email]);

  if (!list) return <Loading />;
  const word = config.label!.toLowerCase();

  function start(p?: Profile) {
    setError(undefined);
    setEditing(p?.id ?? "new");
    setDraft(p ? { name: p.name, details: Object.fromEntries(Object.entries(p.details).map(([k, v]) => [k, String(v)])) } : { name: "", details: {} });
  }

  async function save() {
    try {
      const path = editing === "new" ? "/profiles" : `/profiles/${editing}`;
      await shopApi(host, path, { method: editing === "new" ? "POST" : "PUT", customer: email, body: JSON.stringify(draft) });
      setEditing(null);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(p: Profile) {
    if (!(await confirmAction(`Remove ${p.name || `this ${word}`}? Past bookings still show it.`))) return;
    await shopApi(host, `/profiles/${p.id}`, { method: "DELETE", customer: email });
    load();
  }

  const form = (
    <div className="mt-3 rounded-lg bg-slate-50 p-3">
      <ProfileFields config={config} value={draft} onChange={setDraft} />
      <ErrorNote>{error}</ErrorNote>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={save} className="rounded-lg bg-[var(--store)] px-3 py-1.5 text-sm font-semibold text-white">Save</button>
        <button type="button" onClick={() => setEditing(null)} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 ring-1 ring-slate-300">Cancel</button>
      </div>
    </div>
  );
  const noteList = (items: SharedNote[]) => items.length > 0 && (
    <ul className="mt-3 space-y-2 border-t border-slate-100 pt-3">
      {items.map((n) => (
        <li key={n.id} className="text-sm">
          <p className="text-xs text-slate-500">{new Date(n.lesson_at ?? n.created_at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}{n.topic && <span className="font-semibold text-slate-800"> · {n.topic}</span>}</p>
          {n.body && <p className="mt-0.5 whitespace-pre-line text-slate-700">{n.body}</p>}
          {n.homework && <p className="mt-0.5 text-xs text-slate-600"><span className="font-semibold">To practise:</span> {n.homework}</p>}
        </li>
      ))}
    </ul>
  );
  const loose = notes.filter((n) => !n.profile_id || !list.some((p) => p.id === n.profile_id));

  return (
    <section className="mt-6 space-y-3">
      {list.length === 0 && editing !== "new" && <p className="rounded-xl bg-slate-50 px-5 py-6 text-center text-sm text-slate-500">No {config.plural!.toLowerCase()} saved yet. Add one here or when you book.</p>}
      {list.map((p) => (
        <div key={p.id} className="rounded-xl p-4 ring-1 ring-slate-200">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">{p.name || config.label}</p>
              <p className="truncate text-sm text-slate-500">{p.summary}</p>
            </div>
            <div className="flex shrink-0 gap-3 text-sm">
              <button type="button" onClick={() => start(p)} className="font-semibold text-[var(--store)]">Edit</button>
              <button type="button" onClick={() => remove(p)} className="text-slate-400 hover:text-red-600">Remove</button>
            </div>
          </div>
          {editing === p.id && form}
          {noteList(notes.filter((n) => n.profile_id === p.id))}
        </div>
      ))}
      {editing === "new" ? form : <button type="button" onClick={() => start()} className="text-sm font-semibold text-[var(--store)]">+ Add a {word}</button>}
      {loose.length > 0 && (
        <div className="rounded-xl p-4 ring-1 ring-slate-200">
          <p className="font-semibold text-slate-900">Lesson notes</p>
          {noteList(loose)}
        </div>
      )}
    </section>
  );
}
