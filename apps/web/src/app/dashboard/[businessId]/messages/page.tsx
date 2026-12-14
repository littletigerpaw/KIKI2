"use client";

import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface Message { id: string; name: string; email: string; phone: string | null; message: string; fields: [string, string][]; form: string; page: string; status: "new" | "done" | "archived"; created_at: string }
interface Inbox { messages: Message[]; new: number }

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Messages from the contact forms on the business's site. */
export default function MessagesPage() {
  const { business } = useBusiness();
  const [show, setShow] = useState<"open" | "archived">("open");
  const { data, setData, reload } = useApi<Inbox>(`/businesses/${business.id}/messages?show=${show}`);
  const [open, setOpen] = useState<string>();

  async function setStatus(m: Message, status: Message["status"]) {
    const updated = await api<Message>(`/businesses/${business.id}/messages/${m.id}`, { method: "PUT", body: JSON.stringify({ status }) });
    if (status === "archived" || show === "archived") reload(); // it moves between the inbox and the archive
    else if (data) setData({ ...data, new: data.new + (status === "new" ? 1 : m.status === "new" ? -1 : 0), messages: data.messages.map((x) => (x.id === m.id ? updated : x)) });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Messages {data && data.new > 0 && <span className="ml-1 rounded-full bg-rose-500 px-2 py-0.5 align-middle text-sm text-white">{data.new} new</span>}</h1>
          <p className="text-sm text-slate-500">From the contact forms on your site. You also get an email for each one.</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-200/70 p-1 text-sm font-semibold">
          {(["open", "archived"] as const).map((v) => (
            <button key={v} onClick={() => setShow(v)} className={`rounded-md px-3 py-1 ${show === v ? "bg-white shadow-sm" : "text-slate-600"}`}>{v === "open" ? "Inbox" : "Archived"}</button>
          ))}
        </div>
      </div>
      {!data ? <Loading /> : data.messages.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-slate-200 px-6 py-16 text-center text-sm text-slate-500">
          {show === "open" ? "No messages yet. Add a Contact form to your site in KIKI Studio and they'll arrive here." : "Nothing archived."}
        </p>
      ) : (
        <ul className="space-y-2">
          {data.messages.map((m) => (
            <li key={m.id} className={`rounded-xl bg-white shadow-sm ring-1 ${m.status === "new" ? "ring-indigo-300" : "ring-slate-200"}`}>
              <button onClick={() => { setOpen(open === m.id ? undefined : m.id); if (m.status === "new" && open !== m.id) void setStatus(m, "done"); }}
                className="flex w-full items-start gap-3 p-4 text-left">
                <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${m.status === "new" ? "bg-indigo-500" : "bg-transparent"}`} aria-label={m.status === "new" ? "New" : undefined} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className={`truncate ${m.status === "new" ? "font-semibold text-slate-900" : "font-medium text-slate-700"}`}>{m.name || m.email}</span>
                    <span className="shrink-0 text-xs text-slate-400">{when(m.created_at)}</span>
                  </span>
                  <span className="block truncate text-sm text-slate-500">{m.message || m.fields.map(([k, v]) => `${k}: ${v}`).join(" · ")}</span>
                </span>
              </button>
              {open === m.id && (
                <div className="space-y-3 border-t border-slate-100 p-4 text-sm">
                  <p className="text-slate-500">{m.email}{m.phone ? ` · ${m.phone}` : ""}{m.form ? ` · from “${m.form}”` : ""}{m.page ? ` on ${m.page}` : ""}</p>
                  {m.message && <p className="whitespace-pre-line text-slate-800">{m.message}</p>}
                  {m.fields.length > 0 && (
                    <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
                      {m.fields.map(([k, v], i) => <div key={i} className="contents"><dt className="font-medium text-slate-600">{k}</dt><dd className="text-slate-800">{v}</dd></div>)}
                    </dl>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: your message to ${business.name}`)}`} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500">Reply by email</a>
                    {m.phone && <a href={`tel:${m.phone}`} className="rounded-lg px-3 py-1.5 font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">Call</a>}
                    {m.status !== "archived" ? (
                      <>
                        <button onClick={() => setStatus(m, "new")} className="rounded-lg px-3 py-1.5 text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50">Mark as new</button>
                        <button onClick={() => setStatus(m, "archived")} className="rounded-lg px-3 py-1.5 text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50">Archive</button>
                      </>
                    ) : (
                      <button onClick={() => setStatus(m, "done")} className="rounded-lg px-3 py-1.5 text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50">Move back to the inbox</button>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
