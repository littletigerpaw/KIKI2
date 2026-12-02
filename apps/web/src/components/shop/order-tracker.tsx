"use client";

import { useState } from "react";
import { money } from "@/lib/money";
import type { Order } from "@/lib/types";

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** One order in a customer's account: where it is, how to track it, and what's in it. */
export function OrderTracker({ order }: { order: Order }) {
  const [showItems, setShowItems] = useState(false);
  const cancelled = order.status === "cancelled";
  const steps = [
    { label: "Ordered", date: order.created_at, done: true },
    { label: "Preparing", date: null, done: true },
    { label: "Shipped", date: order.shipped_at, done: !!order.shipped_at },
    { label: "Delivered", date: order.delivered_at, done: !!order.delivered_at },
  ];
  const current = steps.filter((s) => s.done).length - 1;
  const headline = cancelled
    ? "Cancelled"
    : order.status === "delivered"
      ? `Delivered ${day(order.delivered_at!)}`
      : order.status === "fulfilled"
        ? "On its way"
        : "Being prepared";

  return (
    <article className="rounded-xl p-5 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className={`text-lg font-semibold ${cancelled ? "text-slate-500" : "text-slate-900"}`}>{headline}</p>
          <p className="text-sm text-slate-500">
            Order #{order.number} · {day(order.created_at)} · {money(order.total_cents)}
          </p>
        </div>
        {order.tracking_url && !cancelled && (
          <a
            href={order.tracking_url}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            Track package ↗
          </a>
        )}
      </div>

      {!cancelled && (
        <ol className="mt-5 grid grid-cols-4" aria-label="Order progress">
          {steps.map((step, i) => (
            <li key={step.label} className="relative flex flex-col items-center text-center" aria-current={i === current ? "step" : undefined}>
              {i > 0 && (
                <span
                  aria-hidden
                  className={`absolute top-2 right-1/2 h-0.5 w-full ${step.done ? "bg-[var(--store)]" : "bg-slate-200"}`}
                />
              )}
              <span
                aria-hidden
                className={`relative z-10 flex size-4 items-center justify-center rounded-full ring-4 ring-white ${
                  step.done ? "bg-[var(--store)]" : "bg-slate-200"
                }`}
              >
                {i === current && <span className="size-1.5 rounded-full bg-white" />}
              </span>
              <span className={`mt-2 text-xs font-medium ${step.done ? "text-slate-900" : "text-slate-400"}`}>
                {step.label}
                <span className="sr-only">{step.done ? " (done)" : " (not yet)"}</span>
              </span>
              {step.date && <span className="text-xs text-slate-500">{day(step.date)}</span>}
            </li>
          ))}
        </ol>
      )}

      {order.carrier_name && !cancelled && (
        <p className="mt-5 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700">
          Shipped with <span className="font-semibold">{order.carrier_name}</span>
          {order.tracking_number && (
            <>
              {" "}
              · tracking number <span className="font-mono">{order.tracking_number}</span>
            </>
          )}
        </p>
      )}
      {order.status === "fulfilled" && !order.carrier_name && (
        <p className="mt-5 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">Your order is on its way. No tracking number was added.</p>
      )}

      <button onClick={() => setShowItems(!showItems)} className="mt-4 text-sm font-semibold text-slate-600 hover:text-slate-900" aria-expanded={showItems}>
        {showItems ? "Hide items" : `Show ${order.items.reduce((n, i) => n + i.quantity, 0)} items`}
      </button>
      {showItems && (
        <ul className="mt-3 space-y-1 text-sm">
          {order.items.map((i) => (
            <li key={`${i.name}:${i.variant_label}`} className="flex justify-between gap-4">
              <span>
                {i.name}
                {i.variant_label && <span className="text-slate-500"> ({i.variant_label})</span>} × {i.quantity}
              </span>
              <span>{money(i.unit_price_cents * i.quantity)}</span>
            </li>
          ))}
          {order.discount_cents > 0 && (
            <li className="flex justify-between text-green-700">
              <span>Discount ({order.discount_code})</span>
              <span>−{money(order.discount_cents)}</span>
            </li>
          )}
        </ul>
      )}
    </article>
  );
}
