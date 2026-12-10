"use client";

import { useEffect, useState } from "react";
import { ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { FoodOrder, FoodStatus } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import type { Ordering } from "./ordering-settings";
import { confirmAction } from "@/lib/dialog";

const COLUMNS: { status: FoodStatus; title: string; tone: string }[] = [
  { status: "new", title: "New", tone: "bg-amber-50 ring-amber-200" },
  { status: "preparing", title: "Preparing", tone: "bg-blue-50 ring-blue-200" },
  { status: "ready", title: "Ready", tone: "bg-green-50 ring-green-200" },
  { status: "out_for_delivery", title: "Out for delivery", tone: "bg-violet-50 ring-violet-200" },
];

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const minutesAgo = (iso: string, now: number) => Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));

/** The kitchen's live board: refreshes every 10 seconds; the tab title shows how many are new. */
export function Kitchen({ businessId }: { businessId: string }) {
  const path = `/businesses/${businessId}/food-orders`;
  const { data: orders, error, reload, setData } = useApi<FoodOrder[]>(path);
  const { data: settings, setData: setSettings } = useApi<Ordering>(`/businesses/${businessId}/ordering-settings`);
  const [now, setNow] = useState(() => Date.now());
  const [actionError, setActionError] = useState<string>();

  useEffect(() => {
    const timer = setInterval(() => {
      reload();
      setNow(Date.now());
    }, 10000);
    return () => clearInterval(timer);
  }, [reload]);

  const fresh = orders?.filter((o) => o.status === "new").length ?? 0;
  useEffect(() => {
    const before = document.title;
    if (fresh) document.title = `(${fresh}) New orders`;
    return () => {
      document.title = before;
    };
  }, [fresh]);

  function replace(updated: FoodOrder) {
    setData((orders ?? []).map((x) => (x.id === updated.id ? updated : x)).filter((x) => !["completed", "cancelled"].includes(x.status)));
  }

  async function move(o: FoodOrder, status: FoodStatus) {
    if (status === "cancelled" && !(await confirmAction(`Cancel order #${o.number}? The customer will be emailed.`))) return;
    setActionError(undefined);
    try {
      const updated = await api<FoodOrder>(`${path}/${o.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      replace(updated);
      if (updated.notice) setActionError(`Order #${o.number}: ${updated.notice}`);
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  async function courier(o: FoodOrder, book: boolean) {
    if (!book && !(await confirmAction(`Cancel the courier for order #${o.number}? You'll need to deliver it yourself.`))) return;
    setActionError(undefined);
    try {
      replace(await api<FoodOrder>(`${path}/${o.id}/courier`, { method: book ? "POST" : "DELETE" }));
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  async function togglePause() {
    if (!settings) return;
    setSettings(await api<Ordering>(`/businesses/${businessId}/ordering-settings/pause`, { method: "PUT", body: JSON.stringify({ paused: !settings.ordering_paused }) }));
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!orders) return <Loading />;
  const hasDelivery = orders.some((o) => o.kind === "delivery") || settings?.delivery_enabled;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-slate-500">Updates every 10 seconds.</p>
        {settings && (
          <button
            onClick={togglePause}
            className={`ml-auto rounded-lg px-4 py-2 text-sm font-semibold ${settings.ordering_paused ? "bg-red-600 text-white hover:bg-red-500" : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"}`}
          >
            {settings.ordering_paused ? "Orders paused · Resume" : "Pause online orders"}
          </button>
        )}
      </div>
      <ErrorNote>{actionError}</ErrorNote>
      <div className={`grid gap-4 ${hasDelivery ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {COLUMNS.filter((c) => hasDelivery || c.status !== "out_for_delivery").map((col) => {
          const list = orders.filter((o) => o.status === col.status);
          return (
            <section key={col.status} className={`rounded-xl p-3 ring-1 ${col.tone}`}>
              <h2 className="mb-3 flex justify-between px-1 text-sm font-semibold text-slate-800">
                {col.title}
                <span>{list.length}</span>
              </h2>
              <ul className="space-y-3">
                {list.map((o) => (
                  <li key={o.id} className="rounded-lg bg-white p-3 text-sm shadow-sm ring-1 ring-slate-200">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-slate-900">
                        #{o.number} · {o.kind === "table" ? `🍽️ Table ${o.table_label}` : o.kind === "pickup" ? "Pickup" : "Delivery"}
                        {o.source !== "online" && (
                          <span className="ml-1.5 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">
                            {o.source === "uber_eats" ? "Uber Eats" : "DoorDash"}
                          </span>
                        )}
                      </p>
                      <span className={`text-xs ${o.scheduled_for ? "font-semibold text-indigo-700" : "text-slate-500"}`}>
                        {o.scheduled_for ? `For ${time(o.scheduled_for)}` : `${minutesAgo(o.created_at, now)} min ago`}
                      </span>
                    </div>
                    <p className="text-slate-600">
                      {o.name} · <a href={`tel:${o.phone}`} className="text-indigo-600">{o.phone}</a>
                    </p>
                    <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                      {o.items.map((i, n) => (
                        <li key={n}>
                          <span className="font-semibold">{i.quantity}×</span> {i.name}
                          {i.choices.length > 0 && <span className="block pl-5 text-xs text-slate-500">{i.choices.map((c) => c.option).join(", ")}</span>}
                          {i.notes && <span className="block pl-5 text-xs font-medium text-amber-700">“{i.notes}”</span>}
                        </li>
                      ))}
                    </ul>
                    {o.notes && <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">{o.notes}</p>}
                    {o.address && (
                      <p className="mt-2 text-xs text-slate-500">
                        {o.address.line1}
                        {o.address.line2 && `, ${o.address.line2}`}, {o.address.city}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-slate-500">{money(o.total_cents)} · paid</p>
                    {o.kind === "delivery" && <CourierLine o={o} />}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {o.status === "new" && <Action onClick={() => move(o, "preparing")}>Start</Action>}
                      {o.status === "preparing" && <Action onClick={() => move(o, "ready")}>Ready</Action>}
                      {o.kind === "delivery" && settings?.delivery_by === "courier" && !activeCourier(o) && o.status !== "out_for_delivery" && (
                        <Action onClick={() => courier(o, true)}>Request courier</Action>
                      )}
                      {o.courier_status && ["requested", "assigned"].includes(o.courier_status) && (
                        <button onClick={() => courier(o, false)} className="text-xs text-slate-500 hover:text-red-600">Cancel courier</button>
                      )}
                      {o.status === "ready" && o.kind === "delivery" && !activeCourier(o) && <Action onClick={() => move(o, "out_for_delivery")}>Out for delivery</Action>}
                      {(o.status === "out_for_delivery" || (o.status === "ready" && (o.kind === "pickup" || o.kind === "table"))) && (
                        <Action onClick={() => move(o, "completed")}>{o.kind === "pickup" ? "Picked up" : o.kind === "table" ? "Served" : "Delivered"}</Action>
                      )}
                      <button onClick={() => move(o, "cancelled")} className="ml-auto text-xs text-slate-400 hover:text-red-600">Cancel</button>
                    </div>
                  </li>
                ))}
                {list.length === 0 && <li className="px-1 py-4 text-center text-xs text-slate-400">Nothing here</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Action({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button onClick={onClick} className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700">
      {children}
    </button>
  );
}

const activeCourier = (o: FoodOrder) => !!o.courier_status && ["requested", "assigned", "picked_up"].includes(o.courier_status);

const COURIER_LABEL: Record<string, string> = {
  requested: "Finding a driver",
  assigned: "Driver assigned",
  picked_up: "Picked up",
  delivered: "Delivered",
  cancelled: "Courier cancelled",
  failed: "Courier failed",
};

function CourierLine({ o }: { o: FoodOrder }) {
  if (!o.courier_status) return null;
  const provider = o.courier_provider === "test" ? "Test courier" : o.courier_provider === "doordash" ? "DoorDash" : "Uber";
  return (
    <p className={`mt-2 rounded px-2 py-1 text-xs ${activeCourier(o) ? "bg-indigo-50 text-indigo-800" : "bg-slate-50 text-slate-500"}`}>
      🚗 {provider}: {COURIER_LABEL[o.courier_status]}
      {o.courier_name && activeCourier(o) && ` · ${o.courier_name}`}
      {o.courier_eta && activeCourier(o) && ` · arrives ~${time(o.courier_eta)}`}
      {o.courier_fee_cents != null && ` · fee ${money(o.courier_fee_cents)}`}
    </p>
  );
}
