"use client";

import { useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { Carrier, Order } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { RefundForm } from "@/components/refund-form";
import { confirmAction } from "@/lib/dialog";

const STATUS: Record<Order["status"], [string, string]> = {
  pending: ["Waiting for payment", "bg-slate-100 text-slate-500"],
  paid: ["To ship", "bg-amber-50 text-amber-700"],
  fulfilled: ["Shipped", "bg-blue-50 text-blue-700"],
  delivered: ["Delivered", "bg-green-50 text-green-700"],
  cancelled: ["Cancelled", "bg-slate-100 text-slate-500"],
};

const CARRIERS: [Carrier | "", string][] = [
  ["", "No tracking (pickup, hand delivery)"],
  ["usps", "USPS"],
  ["ups", "UPS"],
  ["fedex", "FedEx"],
  ["dhl", "DHL"],
  ["other", "Other carrier"],
];

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function OrdersPage() {
  const { business } = useBusiness();
  const path = `/businesses/${business.id}/orders`;
  const { data: orders, error, setData } = useApi<Order[]>(`${path}?source=online`); // in-person sales have their own page
  const [open, setOpen] = useState<string>();
  const [shipping, setShipping] = useState<string>(); // the order whose ship form is open
  const [busy, setBusy] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [filter, setFilter] = useState<"all" | Order["status"]>("all");
  const [refunding, setRefunding] = useState<string>();

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!orders) return <Loading />;

  async function update(order: Order, body: Record<string, unknown>): Promise<boolean> {
    if (body.status === "cancelled" && !(await confirmAction(`Cancel order #${order.number}? Its items go back into stock.`))) return false;
    setBusy(order.id);
    setActionError(undefined);
    try {
      const updated = await api<Order>(`${path}/${order.id}`, { method: "PATCH", body: JSON.stringify(body) });
      setData(orders!.map((o) => (o.id === order.id ? updated : o)));
      return true;
    } catch (e) {
      setActionError((e as Error).message);
      return false;
    } finally {
      setBusy(undefined);
    }
  }

  const toShip = orders.filter((o) => o.status === "paid").length;
  const revenue = orders.filter((o) => o.status !== "cancelled").reduce((sum, o) => sum + o.total_cents, 0);
  const shown = filter === "all" ? orders : orders.filter((o) => o.status === filter);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Online orders</h2>
        <p className="text-sm text-slate-500">Orders customers placed on your website. Sales at the counter are under In-person sales.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ["Orders", String(orders.length)],
          ["To ship", String(toShip)],
          ["Sales", money(revenue)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {(["all", "paid", "fulfilled", "delivered", "cancelled"] as const).map((f) => (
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
                      {when(o.created_at)} · {o.items.reduce((n, i) => n + i.quantity, 0)} items{o.delivery === "pickup" ? " · 🛍️ pickup" : ""}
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
                      {o.delivery === "pickup" ? (
                        <>
                          <p className="mt-5 font-semibold text-slate-900">🛍️ Pickup in store</p>
                          <p className="mt-2 text-slate-600">{o.name} will pick it up. Mark it shipped/ready when it&apos;s packed so they get an email.</p>
                        </>
                      ) : (
                        <>
                          <p className="mt-5 font-semibold text-slate-900">Ship to{o.shipping_cents ? <span className="font-normal text-slate-500"> · paid {money(o.shipping_cents)} shipping</span> : null}</p>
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
                        </>
                      )}
                      <a href={`mailto:${o.email}`} className="mt-2 block text-indigo-600">
                        {o.email}
                      </a>
                    </div>

                    <div className="space-y-4">
                      <p className="font-semibold text-slate-900">Shipping</p>
                      {o.shipped_at && (
                        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
                          <p className="text-slate-700">Shipped {when(o.shipped_at)}</p>
                          {o.delivered_at && <p className="text-green-700">Delivered {when(o.delivered_at)}</p>}
                          {o.carrier_name ? (
                            <p className="mt-2">
                              <span className="font-medium">{o.carrier_name}</span>
                              {o.tracking_number && <span className="font-mono text-slate-600"> · {o.tracking_number}</span>}
                              {o.tracking_url && (
                                <a href={o.tracking_url} target="_blank" rel="noreferrer" className="ml-2 font-semibold text-indigo-600">
                                  Track ↗
                                </a>
                              )}
                            </p>
                          ) : (
                            <p className="mt-1 text-slate-500">No tracking number</p>
                          )}
                        </div>
                      )}

                      {shipping === o.id ? (
                        <ShipForm
                          order={o}
                          busy={busy === o.id}
                          onCancel={() => setShipping(undefined)}
                          onShip={async (details) => {
                            if (await update(o, { status: "fulfilled", ...details })) setShipping(undefined);
                          }}
                        />
                      ) : (
                        <div className="flex flex-wrap gap-3">
                          {o.status === "paid" && (
                            <button onClick={() => setShipping(o.id)} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500">
                              Mark shipped
                            </button>
                          )}
                          {o.status === "fulfilled" && (
                            <>
                              <button
                                disabled={busy === o.id}
                                onClick={() => update(o, { status: "delivered" })}
                                className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                              >
                                Mark delivered
                              </button>
                              <button onClick={() => setShipping(o.id)} className="font-medium text-indigo-600 hover:text-indigo-500">
                                {o.carrier ? "Edit tracking" : "Add tracking"}
                              </button>
                              <button disabled={busy === o.id} onClick={() => update(o, { status: "paid" })} className="font-medium text-slate-500 hover:text-slate-800">
                                Mark not shipped
                              </button>
                            </>
                          )}
                          {o.status === "delivered" && (
                            <button disabled={busy === o.id} onClick={() => update(o, { status: "fulfilled" })} className="font-medium text-slate-500 hover:text-slate-800">
                              Mark not delivered
                            </button>
                          )}
                          {(o.status === "paid" || o.status === "fulfilled") && (
                            <button disabled={busy === o.id} onClick={() => update(o, { status: "cancelled" })} className="font-medium text-slate-400 hover:text-red-600">
                              Cancel order
                            </button>
                          )}
                          {business.role !== "staff" && o.status !== "cancelled" && (o.refunded_cents ?? 0) < o.total_cents && (
                            <button onClick={() => setRefunding(refunding === o.id ? undefined : o.id)} className="font-medium text-slate-500 hover:text-slate-800">Refund…</button>
                          )}
                        </div>
                      )}
                      {(o.card_label || (o.refunded_cents ?? 0) > 0) && (
                        <p className="mt-2 text-xs text-slate-500">{o.card_label ? `Paid with ${o.card_label}` : ""}{(o.refunded_cents ?? 0) > 0 ? ` · Refunded ${money(o.refunded_cents ?? 0)}` : ""}</p>
                      )}
                      {refunding === o.id && (
                        <div className="mt-3"><RefundForm businessId={business.id} order={o} onCancel={() => setRefunding(undefined)}
                          onDone={(updated) => { setRefunding(undefined); setData(orders!.map((x) => (x.id === updated.id ? updated : x))); }} /></div>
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

function ShipForm({
  order,
  busy,
  onShip,
  onCancel,
}: {
  order: Order;
  busy: boolean;
  onShip: (details: { carrier?: Carrier; tracking_number?: string; tracking_link?: string }) => void;
  onCancel: () => void;
}) {
  const [carrier, setCarrier] = useState<Carrier | "">(order.carrier ?? "usps");
  const [number, setNumber] = useState(order.tracking_number ?? "");
  const [link, setLink] = useState(order.carrier === "other" ? (order.tracking_url ?? "") : "");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!carrier) return onShip({});
    if (carrier === "other") return onShip({ carrier, tracking_link: link.trim(), ...(number.trim() ? { tracking_number: number.trim() } : {}) });
    onShip({ carrier, tracking_number: number.trim() });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <label className="block text-sm font-medium text-slate-700">
        Carrier
        <select value={carrier} onChange={(e) => setCarrier(e.target.value as Carrier | "")} className={`mt-1 ${inputClass}`}>
          {CARRIERS.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {carrier && (
        <label className="block text-sm font-medium text-slate-700">
          Tracking number{carrier === "other" && " (optional)"}
          <input
            required={carrier !== "other"}
            pattern="[A-Za-z0-9 \-]{4,40}"
            title="4–40 letters, numbers, spaces or dashes"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="1Z999AA10123456784"
            className={`mt-1 font-mono ${inputClass}`}
          />
        </label>
      )}
      {carrier === "other" && (
        <label className="block text-sm font-medium text-slate-700">
          Tracking link
          <input type="url" required value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" className={`mt-1 ${inputClass}`} />
        </label>
      )}
      <p className="text-xs text-slate-500">The customer gets an email with the tracking link, and can follow it from their account.</p>
      <div className="flex gap-3">
        <button type="submit" disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
          {busy ? "Saving…" : order.status === "paid" ? "Mark shipped" : "Save tracking"}
        </button>
        <button type="button" onClick={onCancel} className="text-sm font-medium text-slate-500 hover:text-slate-800">
          Cancel
        </button>
      </div>
    </form>
  );
}
