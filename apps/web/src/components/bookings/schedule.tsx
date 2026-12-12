"use client";

import { useCallback, useState } from "react";
import { CheckOut } from "@/components/bookings/check-out";
import { MoveBooking } from "@/components/bookings/move-booking";
import { VisitDetails } from "@/components/bookings/home-visit";
import { type JobSettings, JobTracker } from "@/components/jobs/jobs";
import { ProgressNotes } from "@/components/progress/progress-notes";
import { NewBooking } from "@/components/bookings/new-booking";
import { ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { Booking } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { calendarDay, timeIn } from "@/lib/when";
import { confirmAction } from "@/lib/dialog";

const STATUS: Record<Booking["status"], [string, string]> = {
  confirmed: ["Booked", "bg-blue-50 text-blue-700"],
  completed: ["Done", "bg-green-50 text-green-700"],
  no_show: ["No-show", "bg-amber-50 text-amber-700"],
  cancelled: ["Cancelled", "bg-slate-100 text-slate-500"],
};

/** "Today" in the business's time zone, as YYYY-MM-DD. */
const todayIn = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function Schedule({ businessId, timeZone, inStore = false }: { businessId: string; timeZone: string; inStore?: boolean }) {
  const [day, setDay] = useState(() => todayIn(timeZone));
  const { data: bookings, error, setData } = useApi<Booking[]>(`/businesses/${businessId}/bookings?start=${day}`);
  const { data: jobs } = useApi<JobSettings>(`/businesses/${businessId}/job-tracking`);
  const { data: profileCfg } = useApi<{ kind: string | null }>(`/businesses/${businessId}/profiles/settings`);
  const lessons = profileCfg?.kind === "student" || profileCfg?.kind === "child"; // tutoring, music, swim school...
  const [actionError, setActionError] = useState<string>();
  const [moving, setMoving] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [checking, setChecking] = useState<string>();
  const [cancelling, setCancelling] = useState<string>();
  async function cancelFollowing(b: Booking) {
    try {
      const gone = await api<Booking[]>(`/businesses/${businessId}/bookings/${b.id}/cancel-following`, { method: "POST", body: JSON.stringify({ notify: true }) });
      const byId = new Map(gone.map((x) => [x.id, x]));
      setData(bookings!.map((x) => byId.get(x.id) ?? x));
      setCancelling(undefined);
      setNotice(`Cancelled ${gone.length} ${gone.length === 1 ? "booking" : "bookings"} in the series.`);
    } catch (e) {
      setActionError((e as Error).message);
    }
  }
  const replace = (updated: Booking) => setData(bookings!.map((x) => (x.id === updated.id ? updated : x)));
  async function undoCheckout(b: Booking) {
    if (!(await confirmAction("Clear this checkout? Use this if it was entered by mistake."))) return;
    try {
      replace(await api<Booking>(`/businesses/${businessId}/bookings/${b.id}/checkout`, { method: "DELETE" }));
    } catch (e) {
      setActionError((e as Error).message);
    }
  }
  const [notice, setNotice] = useState<string>();
  const times = useCallback(
    (d: string) => api<{ start: string }[]>(`/businesses/${businessId}/bookings/${moving}/times?date=${d}`).then((r) => r.map((t) => t.start)),
    [businessId, moving],
  );
  const today = todayIn(timeZone);

  async function setStatus(b: Booking, status: Booking["status"]) {
    if (status === "cancelled" && !(await confirmAction(`Cancel ${b.name}'s ${b.service_name}? They'll get an email.`))) return;
    setActionError(undefined);
    try {
      const updated = await api<Booking>(`/businesses/${businessId}/bookings/${b.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      setData(bookings!.map((x) => (x.id === b.id ? updated : x)));
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  const active = (bookings ?? []).filter((b) => b.status !== "cancelled");

  return (
    <section className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
        <button onClick={() => setDay(addDays(day, -1))} aria-label="Previous day" className="rounded-lg px-2.5 py-1 ring-1 ring-slate-200 hover:bg-slate-50">
          ‹
        </button>
        <button onClick={() => setDay(addDays(day, 1))} aria-label="Next day" className="rounded-lg px-2.5 py-1 ring-1 ring-slate-200 hover:bg-slate-50">
          ›
        </button>
        <h2 className="font-semibold text-slate-900">{calendarDay(day, "long")}</h2>
        {day !== today && (
          <button onClick={() => setDay(today)} className="text-sm font-medium text-indigo-600">
            Today
          </button>
        )}
        <input type="date" aria-label="Go to day" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="ml-auto rounded-lg border-0 px-2 py-1 text-sm ring-1 ring-slate-300" />
        {!adding && (
          <button onClick={() => { setAdding(true); setNotice(undefined); }} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500">+ New booking</button>
        )}
        {bookings && (
          <span className="w-full text-sm text-slate-500 sm:w-auto">
            {active.length} {active.length === 1 ? "booking" : "bookings"}
          </span>
        )}
      </div>
      {adding && (
        <NewBooking businessId={businessId} timeZone={timeZone} day={day} onClose={() => setAdding(false)}
          onBooked={(created, skipped) => {
            setAdding(false);
            const onDay = created.filter((b) => new Date(b.starts_at).toLocaleDateString("en-CA", { timeZone }) === day);
            if (bookings) setData([...bookings, ...onDay].sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
            setNotice(`Booked ${created.length} ${created.length === 1 ? "time" : "times"}${skipped.length
              ? `. Couldn't book ${skipped.map((s) => new Date(s.start).toLocaleDateString(undefined, { timeZone, month: "short", day: "numeric" })).join(", ")} (taken or closed).` : "."}`);
          }} />
      )}
      {notice && <p className="mx-5 mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200">{notice}</p>}
      {actionError && (
        <div className="px-5 pt-4">
          <ErrorNote>{actionError}</ErrorNote>
        </div>
      )}
      {error ? (
        <div className="p-5">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : !bookings ? (
        <Loading />
      ) : bookings.length === 0 ? (
        <p className="px-5 py-16 text-center text-sm text-slate-500">Nothing booked this day.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {bookings.map((b) => {
            const [label, look] = STATUS[b.status];
            return (
              <li key={b.id} className={`flex flex-wrap gap-4 px-5 py-4 ${b.status === "cancelled" ? "opacity-60" : ""}`}>
                <div className="w-20 shrink-0">
                  <p className="font-semibold text-slate-900 tabular-nums">{timeIn(b.starts_at, timeZone)}</p>
                  <p className="text-xs text-slate-500 tabular-nums">to {timeIn(b.ends_at, timeZone)}</p>
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold text-slate-900">
                    {b.service_name}
                    {b.party_size > 1 && <span className="font-normal text-slate-500"> · {b.party_size} people</span>}
                    {b.series_id && <span className="ml-2 rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700 ring-1 ring-violet-200">🔁 Repeats</span>}
                  </p>
                  <p className="text-slate-700">
                    {b.name} · <a href={`mailto:${b.email}`} className="text-indigo-600">{b.email}</a>
                    {b.phone && (
                      <>
                        {" "}
                        · <a href={`tel:${b.phone}`} className="text-indigo-600">{b.phone}</a>
                      </>
                    )}
                  </p>
                  <p className="text-slate-500">
                    {b.staff_name ? `With ${[b.staff_name, ...(b.extra_staff_names ?? [])].join(" & ")}` : "Any team member"}
                    {b.pack_credits > 0
                      ? ` · class pack`
                      : b.paid_cents >= b.price_cents && b.paid_cents > 0
                        ? ` · paid ${money(b.paid_cents)} online`
                        : b.paid_cents > 0
                          ? ` · ${money(b.paid_cents)} deposit paid, ${money(b.price_cents - b.paid_cents)} at visit`
                          : b.price_cents > 0 && ` · ${money(b.price_cents)} at visit`}
                    {b.refunded_cents > 0 && ` · ${money(b.refunded_cents)} refunded`}
                  </p>
                  {b.checked_out_at && (
                    <p className="text-emerald-700">
                      ✓ Checked out: {money(b.visit_paid_cents)} {b.visit_method === "cash" ? "cash" : b.visit_method === "card" ? "card" : ""}
                      {b.tip_cents > 0 && ` + ${money(b.tip_cents)} tip`}{" "}
                      <button onClick={() => undoCheckout(b)} className="text-xs text-slate-400 hover:text-slate-700 hover:underline">Undo</button>
                    </p>
                  )}
                  {(b.add_ons?.length ?? 0) > 0 && <p className="mt-1 text-xs font-medium text-indigo-700">+ {b.add_ons!.map((a) => a.name).join(", ")}</p>}
                  {b.profile_summary && <p className="mt-1 text-xs font-medium text-slate-700">🏷️ {b.profile_summary}</p>}
                  {b.guests != null && <p className="mt-1 text-xs text-slate-600">👥 {b.guests} guests</p>}
                  {b.room_name && <p className="mt-1 text-xs text-slate-500">🚪 {b.room_name}</p>}
                  {(b.forms_needed ?? 0) > 0 && <BookingForms businessId={businessId} booking={b} />}
                  {(b.address || (b.photos?.length ?? 0) > 0 || jobs?.on) && b.status !== "cancelled" && (
                    <VisitDetails businessId={businessId} bookingId={b.id} address={b.address} zip={b.zip} photos={b.photos} />
                  )}
                  {jobs?.on && b.status !== "cancelled" && (
                    <>
                      {b.job_status && <p className="mt-1 text-xs font-semibold text-emerald-700">🔧 {b.job_status}</p>}
                      <JobTracker businessId={businessId} bookingId={b.id} settings={jobs} />
                    </>
                  )}
                  {lessons && b.status !== "cancelled" && <ProgressNotes businessId={businessId} target={{ booking_id: b.id }} />}
                  {b.notes && <p className="mt-1 text-slate-600">“{b.notes}”</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>{label}</span>
                  {b.status !== "cancelled" && (
                    <div className="flex gap-3 text-sm font-medium">
                      {b.status !== "completed" && (
                        <button onClick={() => setStatus(b, "completed")} className="text-green-700 hover:text-green-900">
                          Done
                        </button>
                      )}
                      {b.status !== "no_show" && (
                        <button onClick={() => setStatus(b, "no_show")} className="text-amber-700 hover:text-amber-900">
                          No-show
                        </button>
                      )}
                      {b.status !== "confirmed" && (
                        <button onClick={() => setStatus(b, "confirmed")} className="text-slate-500 hover:text-slate-800">
                          Undo
                        </button>
                      )}
                      {b.status === "confirmed" && b.service_id && (
                        <button onClick={() => setMoving(moving === b.id ? undefined : b.id)} className="text-indigo-600 hover:text-indigo-800">Move</button>
                      )}
                      {(b.status === "confirmed" || b.status === "completed") && !b.checked_out_at && (
                        <button onClick={() => setChecking(checking === b.id ? undefined : b.id)} className="font-semibold text-indigo-700 hover:text-indigo-900">Check out</button>
                      )}
                      <button onClick={() => (b.series_id && b.status === "confirmed" ? setCancelling(cancelling === b.id ? undefined : b.id) : setStatus(b, "cancelled"))} className="text-slate-400 hover:text-red-600">
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
                {cancelling === b.id && (
                  <div className="mt-3 flex w-full flex-wrap items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm ring-1 ring-rose-200">
                    <span className="font-medium text-rose-900">Cancel {b.name.split(" ")[0]}&apos;s repeating booking:</span>
                    <button onClick={() => { setCancelling(undefined); setStatus(b, "cancelled"); }} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-rose-700 ring-1 ring-rose-300 hover:bg-rose-100">Just this one</button>
                    <button onClick={async () => { if ((await confirmAction(`Cancel this and every later booking in ${b.name}'s series? They'll get one email.`))) cancelFollowing(b); }} className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700">This and all following</button>
                    <button onClick={() => setCancelling(undefined)} className="px-2 text-slate-500 hover:text-slate-800">Keep</button>
                  </div>
                )}
                {checking === b.id && (
                  <CheckOut businessId={businessId} booking={b} register={inStore} onCancel={() => setChecking(undefined)}
                    onDone={(updated) => { replace(updated); setChecking(undefined); }} />
                )}
                {moving === b.id && (
                  <MoveBooking booking={b} timeZone={timeZone} times={times} team
                    move={(start, notify) => api<Booking>(`/businesses/${businessId}/bookings/${b.id}/move`, { method: "POST", body: JSON.stringify({ start, notify }) })}
                    onDone={(updated) => {
                      const sameDay = new Date(updated.starts_at).toLocaleDateString("en-CA", { timeZone }) === day;
                      setData(bookings!.flatMap((x) => (x.id === updated.id ? (sameDay ? [updated] : []) : [x])));
                      setMoving(undefined);
                    }}
                    onCancel={() => setMoving(undefined)} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}


interface FormsOut {
  needed: number; signed: number; sign_url: string | null;
  forms: { id: string; template_name: string; participant_name: string; signed_at: string; answers: { label: string; answer: unknown }[] }[];
}

/** Forms signed for a booking (waivers, health intake), with every answer for the team before the visit. */
function BookingForms({ businessId, booking: b }: { businessId: string; booking: Booking }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { data } = useApi<FormsOut>(open ? `/businesses/${businessId}/bookings/${b.id}/forms` : null);
  const done = (b.forms_signed ?? 0) >= (b.forms_needed ?? 0);
  const show = (v: unknown) => (v === true ? "Yes" : v === false ? "No" : v == null || v === "" ? "–" : String(v));
  return (
    <div className="mt-1 text-xs">
      <span className={`font-semibold ${done ? "text-emerald-700" : "text-amber-700"}`}>📝 Forms {b.forms_signed}/{b.forms_needed} signed</span>
      <button onClick={() => setOpen(!open)} className="ml-2 font-medium text-indigo-600">{open ? "Hide" : done ? "View answers" : "Details"}</button>
      {open && (!data ? <p className="mt-1 text-slate-500">Loading…</p> : (
        <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-2">
          {data.forms.map((f) => (
            <div key={f.id}>
              <p className="font-semibold text-slate-800">{f.template_name} · {f.participant_name}</p>
              <dl className="mt-0.5 space-y-0.5">
                {f.answers.map((a, i) => <div key={i} className="flex gap-2"><dt className="text-slate-500">{a.label}:</dt><dd className="font-medium text-slate-900">{show(a.answer)}</dd></div>)}
              </dl>
            </div>
          ))}
          {!done && data.sign_url && (
            <button onClick={async () => { await navigator.clipboard.writeText(data.sign_url!); setCopied(true); }} className="font-medium text-indigo-600">
              {copied ? "Link copied ✓" : "Copy the signing link to send them"}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
