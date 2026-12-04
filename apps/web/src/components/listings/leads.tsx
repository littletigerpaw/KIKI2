"use client";

import { useState } from "react";
import { Card, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import type { Inquiry, Member } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const STATUS: Record<Inquiry["status"], [string, string]> = {
  new: ["New", "bg-amber-50 text-amber-700"],
  contacted: ["Contacted", "bg-blue-50 text-blue-700"],
  showing: ["Showing set", "bg-violet-50 text-violet-700"],
  closed: ["Closed", "bg-slate-100 text-slate-500"],
};

export function Leads({ businessId }: { businessId: string }) {
  const [show, setShow] = useState<"open" | "all">("open");
  const path = `/businesses/${businessId}/inquiries`;
  const { data: leads, error, setData } = useApi<Inquiry[]>(`${path}?show=${show}`);
  const { data: team } = useApi<Member[]>(`/businesses/${businessId}/members`);
  const [actionError, setActionError] = useState<string>();

  async function update(lead: Inquiry, change: Partial<Pick<Inquiry, "status" | "agent_id" | "notes">>) {
    setActionError(undefined);
    try {
      const updated = await api<Inquiry>(`${path}/${lead.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: lead.status, agent_id: lead.agent_id, notes: lead.notes, ...change }),
      });
      setData((leads ?? []).map((l) => (l.id === lead.id ? updated : l)).filter((l) => show === "all" || l.status !== "closed"));
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  return (
    <Card
      title="Leads"
      description="Questions and showing requests from your site. Buyers get a copy by email; they never see your notes."
      action={
        <select value={show} onChange={(e) => setShow(e.target.value as "open" | "all")} aria-label="Show" className="rounded-lg border-0 py-1.5 pl-3 pr-8 text-sm ring-1 ring-slate-300">
          <option value="open">Open leads</option>
          <option value="all">All leads</option>
        </select>
      }
    >
      <ErrorNote>{actionError}</ErrorNote>
      {!leads ? (
        <Loading />
      ) : leads.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No {show === "open" ? "open " : ""}leads right now.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {leads.map((l) => {
            const [label, look] = STATUS[l.status];
            return (
              <li key={l.id} className="grid gap-3 py-4 sm:grid-cols-[1fr_220px]">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-slate-900">
                    {l.kind === "showing" ? "Showing request" : "Question"} · {l.property_title ?? "General"}
                  </p>
                  <p className="text-slate-700">
                    {l.name} · <a href={`mailto:${l.email}`} className="text-indigo-600">{l.email}</a>
                    {l.phone && <> · <a href={`tel:${l.phone}`} className="text-indigo-600">{l.phone}</a></>}
                  </p>
                  {l.preferred_times && <p className="text-slate-500">Prefers: {l.preferred_times}</p>}
                  {l.message && <p className="mt-1 text-slate-600">“{l.message}”</p>}
                  <p className="mt-1 text-xs text-slate-400">{new Date(l.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</p>
                  <textarea
                    defaultValue={l.notes ?? ""}
                    rows={1}
                    maxLength={2000}
                    placeholder="Private notes (saved when you click away)"
                    aria-label="Private notes"
                    onBlur={(e) => e.target.value !== (l.notes ?? "") && update(l, { notes: e.target.value || null })}
                    className="mt-2 w-full rounded-md border-0 px-2 py-1 text-sm ring-1 ring-slate-200"
                  />
                </div>
                <div className="space-y-2">
                  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>{label}</span>
                  <select value={l.status} onChange={(e) => update(l, { status: e.target.value as Inquiry["status"] })} aria-label="Lead status" className="block w-full rounded-md border-0 py-1 pl-2 text-sm ring-1 ring-slate-300">
                    {Object.entries(STATUS).map(([k, [text]]) => <option key={k} value={k}>{text}</option>)}
                  </select>
                  <select value={l.agent_id ?? ""} onChange={(e) => update(l, { agent_id: e.target.value || null })} aria-label="Agent" className="block w-full rounded-md border-0 py-1 pl-2 text-sm ring-1 ring-slate-300">
                    <option value="">No agent</option>
                    {team?.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name ?? m.email}</option>)}
                  </select>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
