"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { StoreContext } from "@/components/store-shell";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import type { FoodOrder, FoodStatus } from "@/lib/types";
import { timeIn } from "@/lib/when";

const HEADLINES: Record<FoodStatus, (o: FoodOrder) => string> = {
  new: () => "Order received",
  preparing: () => "Being prepared",
  ready: (o) => (o.kind === "pickup" ? "Ready for pickup!" : o.kind === "table" ? "On its way to your table" : "Packed and about to leave"),
  out_for_delivery: () => "On its way!",
  completed: (o) => (o.kind === "pickup" ? "Picked up. Enjoy!" : o.kind === "table" ? "Served. Enjoy!" : "Delivered. Enjoy!"),
  cancelled: () => "Order cancelled",
};

/** A restaurant order's live status; refreshes itself every 10 seconds. */
export function OrderStatus({ host, base, orderId, accessKey, timeZone }: Pick<StoreContext, "host" | "base"> & { orderId: string; accessKey: string; timeZone: string }) {
  const [order, setOrder] = useState<FoodOrder>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    const load = () =>
      shopApi<FoodOrder>(host, `/food-orders/${orderId}?key=${encodeURIComponent(accessKey)}`).then(
        (o) => {
          setOrder(o);
          setError(undefined);
        },
        (e: Error) => setError(e.message),
      );
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [host, orderId, accessKey]);

  if (error && !order) return <div className="mx-auto max-w-xl px-6 py-24"><ErrorNote>{error}</ErrorNote></div>;
  if (!order) return <Loading />;

  const steps: { key: FoodStatus[]; label: string }[] = [
    { key: ["new"], label: "Received" },
    { key: ["preparing"], label: "Preparing" },
    { key: order.kind === "pickup" ? ["ready"] : ["ready", "out_for_delivery"], label: order.kind === "pickup" ? "Ready" : "On its way" },
    { key: ["completed"], label: order.kind === "pickup" ? "Picked up" : "Delivered" },
  ];
  const at = steps.findIndex((s) => s.key.includes(order.status));
  const cancelled = order.status === "cancelled";

  return (
    <div className="mx-auto max-w-xl px-6 py-12">
      <p className="text-sm text-slate-500">
        Order #{order.number} · {order.kind === "pickup" ? "Pickup" : "Delivery"}
        {order.scheduled_for ? ` for ${timeIn(order.scheduled_for, timeZone)}` : ""}
      </p>
      <h1 className={`mt-1 text-3xl font-bold ${cancelled ? "text-slate-500" : "text-slate-900"}`}>{HEADLINES[order.status](order)}</h1>
      {!cancelled && (
        <ol className="mt-8 grid grid-cols-4" aria-label="Order progress">
          {steps.map((step, i) => (
            <li key={step.label} className="relative flex flex-col items-center text-center" aria-current={i === at ? "step" : undefined}>
              {i > 0 && <span aria-hidden className={`absolute top-2 right-1/2 h-0.5 w-full ${i <= at ? "bg-[var(--store)]" : "bg-slate-200"}`} />}
              <span aria-hidden className={`relative z-10 size-4 rounded-full ring-4 ring-white ${i <= at ? "bg-[var(--store)]" : "bg-slate-200"} ${i === at && order.status !== "completed" ? "animate-pulse" : ""}`} />
              <span className={`mt-2 text-xs font-medium ${i <= at ? "text-slate-900" : "text-slate-400"}`}>{step.label}</span>
            </li>
          ))}
        </ol>
      )}
      {order.courier_status && ["assigned", "picked_up"].includes(order.courier_status) && !cancelled && (
        <div className="mt-8 flex items-center gap-4 rounded-xl bg-slate-50 p-4">
          <span className="text-2xl" aria-hidden>🚗</span>
          <p className="flex-1 text-sm text-slate-700">
            {order.courier_status === "picked_up" ? `${order.courier_name ?? "Your driver"} has your food and is on the way.` : `${order.courier_name ?? "A driver"} is heading to the restaurant.`}
            {order.courier_eta && <span className="block text-slate-500">Arriving around {timeIn(order.courier_eta, timeZone)}</span>}
          </p>
          {order.courier_tracking_url && (
            <a href={order.courier_tracking_url} target="_blank" rel="noreferrer" className="rounded-lg bg-[var(--store)] px-3 py-2 text-sm font-semibold text-white">
              Track driver
            </a>
          )}
        </div>
      )}
      <p className="mt-6 text-center text-xs text-slate-400">This page updates by itself.</p>
      <div className="mt-8 rounded-xl bg-slate-50 p-5">
        <ul className="space-y-2 text-sm">
          {order.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-3">
              <span>
                {i.quantity} × {i.name}
                {i.choices.length > 0 && <span className="block text-xs text-slate-500">{i.choices.map((c) => c.option).join(", ")}</span>}
              </span>
              <span>{money(i.unit_price_cents * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between border-t border-slate-200 pt-3 font-semibold">
          <span>Total</span>
          <span>{money(order.total_cents)}</span>
        </p>
      </div>
      <Link href={`${base}/menu`} className="mt-8 block text-center text-sm font-semibold text-[var(--store)]">Back to the menu</Link>
    </div>
  );
}
