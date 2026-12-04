"use client";

import { useState } from "react";
import { Button, Card, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface Settings { email_hours: number[]; sms_hours: number[]; texting_live: boolean }
interface Sent { source_kind: string; channel: "email" | "sms"; lead_hours: number; sent_to: string; label: string; sent_at: string }

const EMAIL_CHOICES = [[48, "2 days before"], [24, "1 day before"], [2, "2 hours before"]] as const;
const SMS_CHOICES = [[24, "1 day before"], [2, "2 hours before"], [1, "1 hour before"]] as const;
const KIND: Record<string, string> = { booking: "Appointment", tickets: "Tour / event", rental: "Rental" };

export function RemindersManager({ businessId, manager }: { businessId: string; manager: boolean }) {
  const settings = useApi<Settings>(`/businesses/${businessId}/reminder-settings`);
  const log = useApi<Sent[]>(`/businesses/${businessId}/reminders`);
  const [draft, setDraft] = useState<{ email: number[]; sms: number[] }>();
  const [msg, setMsg] = useState<string>();
  const [error, setError] = useState<string>();

  if (settings.error) return <ErrorNote>{settings.error}</ErrorNote>;
  if (!settings.data) return <Loading />;
  const current = draft ?? { email: settings.data.email_hours, sms: settings.data.sms_hours };
  const toggle = (kind: "email" | "sms", h: number) => {
    const list = current[kind];
    setDraft({ ...current, [kind]: list.includes(h) ? list.filter((x) => x !== h) : [...list, h] });
    setMsg(undefined);
  };

  async function save() {
    setError(undefined);
    try {
      await api(`/businesses/${businessId}/reminder-settings`, { method: "PUT", body: JSON.stringify({ email_hours: current.email, sms_hours: current.sms }) });
      setDraft(undefined);
      settings.reload();
      setMsg("Saved.");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const box = (kind: "email" | "sms", h: number, label: string) => (
    <label key={h} className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" disabled={!manager} checked={current[kind].includes(h)} onChange={() => toggle(kind, h)} /> {label}
    </label>
  );
  return (
    <div className="space-y-6">
      <Card title="Reminders" description="KIKI reminds customers before appointments, table reservations, tours, events and rental pickups, so fewer people forget. Reminders include the waiver link if someone hasn't signed yet.">
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-2">
            <p className="font-medium text-slate-900">Email</p>
            {EMAIL_CHOICES.map(([h, label]) => box("email", h, label))}
          </div>
          <div className="space-y-2">
            <p className="font-medium text-slate-900">Text message</p>
            {SMS_CHOICES.map(([h, label]) => box("sms", h, label))}
            <p className="text-xs text-slate-500">Only to customers who tick &quot;Text me a reminder&quot; at checkout (required by US law).</p>
          </div>
        </div>
        {!settings.data.texting_live && (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Texting isn&apos;t switched on for KIKI yet, so text reminders are saved but not sent. Emails go out as normal.</p>
        )}
        {manager && (
          <div className="mt-4 flex items-center gap-3">
            <Button onClick={save} disabled={!draft}>Save</Button>
            {msg && <span className="text-sm text-green-700">{msg}</span>}
          </div>
        )}
        <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
      </Card>

      <Card title="Recently sent">
        {!log.data ? <Loading /> : log.data.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No reminders sent yet. They go out automatically as visits come up.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {log.data.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="w-6 text-center">{r.channel === "sms" ? "💬" : "✉️"}</span>
                <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{r.label}</span><span className="block text-slate-500">{KIND[r.source_kind] ?? r.source_kind} · to {r.sent_to} · {r.lead_hours}h before</span></span>
                <span className="text-xs text-slate-500">{new Date(r.sent_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
