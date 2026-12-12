"use client";

import { useState, type FormEvent } from "react";
import { Button, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { useApi } from "@/lib/use-api";

export interface ProgressNote {
  id: string; email: string; student: string; profile_id: string | null; booking_id: string | null; order_id: string | null;
  lesson_at: string | null; topic: string; body: string; homework: string; shared: boolean; notified: boolean; by_email: string | null; created_at: string;
}

/** Whose notes: a lesson (booking), a class list row (ticket order), or a customer. */
export type NoteTarget = { booking_id: string } | { order_id: string } | { email: string; student?: string };

/** Lesson notes: what was covered, how it went, what to practise. Shared ones are emailed to the family. */
export function ProgressNotes({ businessId, target, startOpen = false }: { businessId: string; target: NoteTarget; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const query = new URLSearchParams(Object.entries(target).filter(([k]) => k !== "student")).toString();
  const { data: notes, reload } = useApi<ProgressNote[]>(open ? `/businesses/${businessId}/progress?${query}` : null);
  const blank = { topic: "", body: "", homework: "", shared: true };
  const [draft, setDraft] = useState(blank);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="mt-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800">📝 Lesson notes</button>;
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/businesses/${businessId}/progress`, { method: "POST", body: JSON.stringify({ ...target, ...draft }) });
      setDraft(blank);
      reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(n: ProgressNote) {
    if (!(await confirmAction(`Delete this note${n.topic ? ` (“${n.topic}”)` : ""}?${n.shared ? " The family won't see it any more." : ""}`))) return;
    try {
      await api(`/businesses/${businessId}/progress/${n.id}`, { method: "DELETE" });
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const set = (k: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft({ ...draft, [k]: e.target.value });
  return (
    <div className="mt-2 space-y-3 rounded-lg bg-indigo-50/60 p-3 text-sm">
      <p className="text-xs font-semibold text-indigo-900">Lesson notes</p>
      <form onSubmit={save} className="space-y-2">
        <input value={draft.topic} onChange={set("topic")} maxLength={200} placeholder="What you covered (e.g. Fractions, Scales in G)" aria-label="What you covered" className={inputClass} />
        <textarea rows={2} value={draft.body} onChange={set("body")} maxLength={4000} placeholder="How it went" aria-label="How it went" className={inputClass} />
        <input value={draft.homework} onChange={set("homework")} maxLength={1000} placeholder="To practise before next time (optional)" aria-label="To practise" className={inputClass} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={draft.shared} onChange={(e) => setDraft({ ...draft, shared: e.target.checked })} />
            Share with the family (they get an email)
          </label>
          <Button type="submit" disabled={busy || !(draft.topic.trim() || draft.body.trim() || draft.homework.trim())} className="!px-3 !py-1.5 !text-xs">
            {busy ? "Saving…" : "Save note"}
          </Button>
        </div>
        <ErrorNote>{error}</ErrorNote>
      </form>
      {notes && notes.length > 0 && (
        <ul className="space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-md bg-white p-2.5 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-500">
                <span>
                  <span className="font-semibold text-slate-800">{n.student}</span> · {new Date(n.lesson_at ?? n.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                  {n.shared ? <span className="ml-2 text-emerald-700">Shared</span> : <span className="ml-2 text-amber-700">Team only</span>}
                </span>
                <button type="button" onClick={() => remove(n)} className="text-slate-400 hover:text-red-600">Delete</button>
              </div>
              {n.topic && <p className="mt-1 font-medium text-slate-900">{n.topic}</p>}
              {n.body && <p className="mt-0.5 whitespace-pre-line text-slate-700">{n.body}</p>}
              {n.homework && <p className="mt-1 text-xs text-indigo-800"><span className="font-semibold">To practise:</span> {n.homework}</p>}
              {n.by_email && <p className="mt-1 text-[11px] text-slate-400">by {n.by_email}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
