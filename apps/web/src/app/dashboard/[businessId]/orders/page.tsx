"use client";

import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { Order } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const STATUS: Record<Order["status"], [string, string]> = {
  paid: ["To fulfil", "bg-amber-50 text-amber-700"],
  fulfilled: ["Fulfilled", "bg-green-50 text-green-700"],
  cancelled: ["Cancelled", "bg-slate-100 text-slate-500"],
};

export default function OrdersPage() {
  const { business } = useBusiness();
  const path = `/businesses/${business.id}/orders`;
  const { data: orders, error, setData } = useApi<Order[]>(path);
  const [open, setOpen] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [filter, setFilter] = useState<"all" | Order["status"]>("all");

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!orders) return <Loading />;

  async function setStatus(order: Order, status: Order["status"]) {
    if (status === "cancelled" && !confirm(`Cancel order #${order.number}? Its items go back into stock.`)) return;
    setBusy(order.id);
    setActionError(undefined);
    try {
      const updated = await api<Order>(`${path}/${order.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      setData(orders!.map((o) => (o.id === order.id ? updated : o)));
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  const toFulfil = orders.filter((o) => o.status === "paid").length;
  const revenue = orders.filter((o) => o.status !== "cancelled").reduce((sum, o) => sum + o.total_cents, 0);
  const shown = filter === "all" ? orders : orders.filter((o) => o.status === filter);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Orders", String(orders.length)],
          ["To fulfil", String(toFulfil)],
          ["Sales", money(revenue)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        {(["all", "paid", "fulfilled", "cancelled"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-sm ${filter === f ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
          >
            {f === "all" ? "All" : STATUS[f][0]}
          </button>
        ))}
      </div>

      <ErrorNote>{actionError}</ErrorNote>

      {shown.length === 0 ? (
        <div className="rounded-xl bg-white px-6 py-16 text-center shadow-sm ring-1 ring-slate-200">
          <p className="text-4xl">📦</p>
          <p className="mt-4 font-semibold text-slate-900">{orders.length === 0 ? "No orders yet" : "Nothing here"}</p>
          {orders.length === 0 && <p className="mt-1 text-sm text-slate-500">Orders from your store show up here.</p>}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          {shown.map((o) => {
            const [label, look] = STATUS[o.status];
            const a = o.shipping_address;
            return (
              <li key={o.id}>
                <button onClick={() => setOpen(open === o.id ? undefined : o.id)} className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-slate-50">
                  <span className="w-16 font-semibold text-slate-900">#{o.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-800">{o.name}</span>
                    <span className="block text-xs text-slate-500">
                      {new Date(o.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                      {o.items.reduce((n, i) => n + i.quantity, 0)} items
                    </span>
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>{label}</span>
                  <span className="w-24 text-right font-semibold">{money(o.total_cents)}</span>
                </button>
                {open === o.id && (
                  <div className="grid gap-6 border-t border-slate-100 bg-slate-50 px-5 py-5 text-sm sm:grid-cols-2">
                    <div>
                      <p className="font-semibold text-slate-900">Items</p>
                      <ul className="mt-2 space-y-1">
                        {o.items.map((i) => (
                          <li key={`${i.name}:${i.variant_label}`} className="flex justify-between gap-4">
                            <span>
                              {i.name}
                              {i.variant_label && <span className="text-slate-500"> ({i.variant_label})</span>} × {i.quantity}
                            </span>
                            <span>{money(i.unit_price_cents * i.quantity)}</span>
                          </li>
                        ))}
                      </ul>
                      {o.discount_cents > 0 && (
                        <p className="mt-2 flex justify-between text-green-700">
                          <span>Discount {o.discount_code}</span>
                          <span>−{money(o.discount_cents)}</span>
                        </p>
                      )}
                      <p className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-semibold">
                        <span>Total</span>
                        <span>{money(o.total_cents)}</span>
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">Ship to</p>
                      <p className="mt-2 leading-relaxed text-slate-600">
                        {o.name}
                        <br />
                        {a.line1}
                        {a.line2 && (
                          <>
                            <br />
                            {a.line2}
                          </>
                        )}
                        <br />
                        {a.city}
                        {a.region && `, ${a.region}`} {a.postal_code}
                        <br />
                        {a.country}
                      </p>
                      <a href={`mailto:${o.email}`} className="mt-2 block text-indigo-600">
                        {o.email}
                      </a>
                      {o.status !== "cancelled" && (
                        <div className="mt-4 flex gap-3">
                          {o.status === "paid" ? (
                            <button
                              disabled={busy === o.id}
                              onClick={() => setStatus(o, "fulfilled")}
                              className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                            >
                              Mark fulfilled
                            </button>
                          ) : (
                            <button disabled={busy === o.id} onClick={() => setStatus(o, "paid")} className="font-medium text-slate-600 hover:text-slate-900">
                              Mark not fulfilled
                            </button>
                          )}
                          <button disabled={busy === o.id} onClick={() => setStatus(o, "cancelled")} className="font-medium text-slate-400 hover:text-red-600">
                            Cancel order
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
