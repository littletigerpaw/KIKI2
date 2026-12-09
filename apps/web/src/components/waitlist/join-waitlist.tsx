"use client";

import { useEffect, useState } from "react";
import { ErrorNote, inputClass } from "@/components/ui";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Customer } from "@/lib/types";

export interface WaitlistSpot {
  token: string; status: "waiting" | "offered" | "booked" | "expired" | "left" | "removed"; kind: "class" | "tickets";
  label: string; starts_at: string; party_size: number; place: number | null; offer_expires_at: string | null;
  service_id: string | null; session_id: string | null; name: string; email: string; phone: string | null; timezone: string;
  price_cents: number | null; pay_now_cents: number; ticket_types: { name: string; price_cents: number; capacity?: number | null }[];
  parent_kind: "event" | "tour" | null; parent_id: string | null;
}

/** "This one's full. Join the waitlist": for a class time (serviceId + start) or an event/tour date (sessionId). */
export function JoinWaitlist({ host, target, maxParty, partySize = 1, what }: {
  host: string; target: { serviceId: string; start: string } | { sessionId: string }; maxParty: number; partySize?: number; what: string;
}) {
  const customer = useCustomerEmail(host);
  const [v, setV] = useState({ name: "", email: "", phone: "", party: partySize });
  const [joined, setJoined] = useState<WaitlistSpot>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then((c) => setV((x) => ({ ...x, name: x.name || c.display_name, email: x.email || c.email })), () => {});
  }, [customer, host]);

  // A plain block, not a <form>: it can sit inside another form (the ticket picker).
  async function submit() {
    if (!v.name.trim() || !/^\S+@\S+\.\S+$/.test(v.email)) return setError("Please add your name and email");
    if (v.phone.trim() && !/^[0-9+()\-. ]{5,40}$/.test(v.phone.trim())) return setError("Please check the phone number");
    setBusy(true);
    setError(undefined);
    try {
      const where = "sessionId" in target ? { session_id: target.sessionId } : { service_id: target.serviceId, start: target.start };
      setJoined(await shopApi<WaitlistSpot>(host, "/waitlist", { method: "POST", customer, body: JSON.stringify({
        ...where, party_size: v.party, name: v.name, email: v.email, phone: v.phone.trim() || null,
      }) }));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  if (joined) {
    return (
      <div className="rounded-xl bg-white p-4 text-sm ring-1 ring-slate-200">
        <p className="font-semibold text-slate-900">You&apos;re on the waitlist (#{joined.place} in line)</p>
        <p className="mt-1 text-slate-600">If a spot opens, we&apos;ll email {joined.email} and hold it for you for a few hours.</p>
      </div>
    );
  }
  const set = (k: "name" | "email" | "phone") => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <div className="space-y-3">
      <div>
        <p className="font-semibold text-slate-900">{what} is full</p>
        <p className="text-sm text-slate-600">Join the waitlist. If a spot opens, we&apos;ll email you and hold it for you for a few hours.</p>
      </div>
      {maxParty > 1 && (
        <label className="block text-sm font-medium text-slate-700">
          People
          <input type="number" min={1} max={maxParty} value={v.party} onChange={(e) => setV({ ...v, party: Math.max(1, Math.min(maxParty, Number(e.target.value) || 1)) })} className={`mt-1 ${inputClass}`} />
        </label>
      )}
      <input required maxLength={120} autoComplete="name" placeholder="Name" aria-label="Name" value={v.name} onChange={set("name")} className={inputClass} />
      <input required type="email" autoComplete="email" placeholder="Email" aria-label="Email" value={v.email} onChange={set("email")} className={inputClass} />
      <input type="tel" pattern="[0-9+()\-. ]{5,40}" autoComplete="tel" placeholder="Phone (optional)" aria-label="Phone" value={v.phone} onChange={set("phone")} className={inputClass} />
      <ErrorNote>{error}</ErrorNote>
      <button type="button" onClick={submit} disabled={busy} className="w-full rounded-lg bg-slate-900 py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
        {busy ? "One moment…" : "Join the waitlist"}
      </button>
    </div>
  );
}
