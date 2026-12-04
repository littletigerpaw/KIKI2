"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ErrorNote, inputClass } from "@/components/ui";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Customer } from "@/lib/types";

export function InquiryForm({ host, propertyId, agentName }: { host: string; propertyId?: string; agentName?: string | null }) {
  const customer = useCustomerEmail(host);
  const [kind, setKind] = useState<"question" | "showing">("showing");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [times, setTimes] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then((c) => {
      setName((n) => n || c.display_name);
      setEmail((e) => e || c.email);
    }, () => {});
  }, [customer, host]);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await shopApi(host, "/inquiries", {
        method: "POST",
        customer,
        body: JSON.stringify({ property_id: propertyId ?? null, kind, name, email, phone: phone.trim() || null, message, preferred_times: kind === "showing" ? times.trim() || null : null }),
      });
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="rounded-2xl bg-green-50 p-5 text-center ring-1 ring-green-200">
        <p className="font-semibold text-green-900">Sent!</p>
        <p className="mt-1 text-sm text-green-800">{agentName ?? "An agent"} will get back to you soon. A copy is in your email.</p>
      </div>
    );
  }

  const tab = (value: typeof kind, label: string) => (
    <button type="button" onClick={() => setKind(value)} aria-pressed={kind === value} className={`flex-1 rounded-md py-1.5 text-sm font-semibold ${kind === value ? "bg-white shadow-sm" : "text-slate-600"}`}>
      {label}
    </button>
  );
  return (
    <form onSubmit={send} className="space-y-3 rounded-2xl p-5 ring-1 ring-slate-200">
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
        {tab("showing", "Request a showing")}
        {tab("question", "Ask a question")}
      </div>
      <input required maxLength={120} autoComplete="name" placeholder="Name" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      <input required type="email" autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
      <input type="tel" pattern="[0-9+()\-. ]{5,40}" autoComplete="tel" placeholder="Phone (optional)" aria-label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
      {kind === "showing" && (
        <input maxLength={300} placeholder="When suits you? e.g. Saturday morning" aria-label="Preferred times" value={times} onChange={(e) => setTimes(e.target.value)} className={inputClass} />
      )}
      <textarea rows={3} maxLength={2000} required={kind === "question"} placeholder={kind === "question" ? "Your question" : "Anything we should know? (optional)"} aria-label="Message" value={message} onChange={(e) => setMessage(e.target.value)} className={inputClass} />
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-2.5 font-semibold text-white hover:opacity-90 disabled:opacity-50">
        {busy ? "Sending…" : kind === "showing" ? "Request a showing" : "Send question"}
      </button>
    </form>
  );
}
