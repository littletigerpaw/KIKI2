"use client";

import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { type GuestList, GuestRow } from "@/components/events/guest-lists";
import { CheckInBox } from "@/components/tours/departures";
import { ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { TicketOrder } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { timeIn } from "@/lib/when";

interface DoorDate { id: string; event_name: string; starts_at: string; capacity: number; status: string }

/** The door: tonight's ticket holders and guest lists in one search, with check-in. Built for a phone or tablet. */
export default function DoorPage() {
  const { business } = useBusiness();
  const { data: dates, error } = useApi<DoorDate[]>(`/businesses/${business.id}/door/dates`);
  const [picked, setPicked] = useState<string>();
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!dates) return <Loading />;
  const date = dates.find((d) => d.id === picked) ?? dates[0];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Door</h1>
        <p className="text-sm text-slate-500">Check in tickets and guest lists for tonight. Search a name, or scan or type a ticket code.</p>
      </div>
      {dates.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No events tonight or tomorrow. Add dates in Events.</p>
      ) : (
        <>
          {dates.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {dates.map((d) => (
                <button key={d.id} onClick={() => setPicked(d.id)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${d.id === date.id ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200"}`}>
                  {d.event_name} · {timeIn(d.starts_at, business.timezone)}
                </button>
              ))}
            </div>
          )}
          <CheckInBox businessId={business.id} />
          <Door key={date.id} businessId={business.id} date={date} />
        </>
      )}
    </div>
  );
}

function Door({ businessId, date }: { businessId: string; date: DoorDate }) {
  const { data: lists, reload: reloadLists } = useApi<GuestList[]>(`/businesses/${businessId}/event-dates/${date.id}/guest-lists`);
  const { data: orders, reload: reloadOrders } = useApi<TicketOrder[]>(`/businesses/${businessId}/sessions/${date.id}/manifest`);
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string>();
  if (!lists || !orders) return <Loading />;

  const find = q.trim().toLowerCase();
  const match = (...v: (string | null | undefined)[]) => !find || v.some((x) => x?.toLowerCase().includes(find));
  const guests = lists.flatMap((l) => l.entries.filter((e) => e.status === "on_list").map((e) => ({ e, list: l.name })))
    .filter(({ e }) => match(e.name, e.email, e.phone));
  const ticketOrders = orders.filter((o) => o.status === "confirmed").filter((o) => match(o.name, o.email, o.phone, ...o.tickets.map((t) => t.code)));
  const allTickets = orders.filter((o) => o.status === "confirmed").flatMap((o) => o.tickets);
  const guestPeople = lists.reduce((n, l) => n + l.people, 0);
  const guestIn = lists.reduce((n, l) => n + l.arrived, 0);
  const ticketsIn = allTickets.filter((t) => t.checked_in_at).reduce((n, t) => n + (t.guests ?? 1), 0); // a table counts its whole group
  const ticketPeople = allTickets.reduce((n, t) => n + (t.guests ?? 1), 0);

  async function arrive(entryId: string, n: number) {
    setErr(undefined);
    try {
      await api(`/businesses/${businessId}/guest-entries/${entryId}`, { method: "PATCH", body: JSON.stringify({ arrived: n }) });
      reloadLists();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }
  async function ticket(code: string, undo: boolean) {
    setErr(undefined);
    try {
      await api(`/businesses/${businessId}/tickets/check-in`, { method: "POST", body: JSON.stringify({ code, session_id: date.id, undo }) });
      reloadOrders();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 text-center">
        <Count label="Inside" value={ticketsIn + guestIn} />
        <Count label="Ticket holders" value={`${ticketsIn}/${ticketPeople}`} />
        <Count label="Guest lists" value={`${guestIn}/${guestPeople}`} />
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name, email, phone or ticket code…" aria-label="Search"
        className="block w-full rounded-xl border-0 px-4 py-3 text-lg ring-2 ring-slate-300 focus:ring-indigo-600 focus:outline-none" />
      <ErrorNote>{err}</ErrorNote>

      <section>
        <h2 className="text-sm font-semibold text-slate-900">Guest lists {find ? `· ${guests.length} found` : ""}</h2>
        {guests.length === 0 ? <p className="mt-1 text-sm text-slate-500">{find ? "Nobody by that name on the lists." : "Nobody on the lists."}</p> : (
          <ul className="mt-1 divide-y divide-slate-100 rounded-xl bg-white px-4 text-sm ring-1 ring-slate-200">
            {guests.map(({ e, list }) => <GuestRow key={e.id} e={e} listName={list} onArrive={(n) => arrive(e.id, n)} />)}
          </ul>
        )}
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-900">Tickets {find ? `· ${ticketOrders.length} found` : ""}</h2>
        {ticketOrders.length === 0 ? <p className="mt-1 text-sm text-slate-500">{find ? "No tickets match." : "No tickets sold yet."}</p> : (
          <ul className="mt-1 divide-y divide-slate-100 rounded-xl bg-white px-4 text-sm ring-1 ring-slate-200">
            {ticketOrders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1 font-medium text-slate-900">{o.name} <span className="font-normal text-slate-500">#{o.number}</span>
                  {o.tickets.filter((t) => t.min_spend_cents).map((t) => (
                    <span key={t.id} className="block text-xs font-normal text-amber-700">{t.type_name}: {money(t.min_spend_cents!)} minimum spend (deposit {money(o.lines.find((l) => l.type === t.type_name)?.unit_price_cents ?? 0)} counts)</span>
                  ))}
                </span>
                {o.tickets.map((t) => (
                  <button key={t.id} onClick={() => ticket(t.code, !!t.checked_in_at)} title={t.checked_in_at ? "Checked in. Tap to undo." : "Tap to check in"}
                    className={`rounded-md px-2 py-1 text-xs font-semibold ring-1 ${t.checked_in_at ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-white text-slate-700 ring-slate-300"}`}>
                    {t.checked_in_at ? "✓ " : ""}{t.type_name}{t.guests && t.guests > 1 ? ` ×${t.guests}` : ""}
                  </button>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Count({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
      <p className="text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </div>
  );
}
