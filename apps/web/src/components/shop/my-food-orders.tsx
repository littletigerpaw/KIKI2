"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import type { FoodOrder } from "@/lib/types";

const LABEL: Record<FoodOrder["status"], string> = {
  new: "Received",
  preparing: "Preparing",
  ready: "Ready",
  out_for_delivery: "On its way",
  completed: "Done",
  cancelled: "Cancelled",
};

export function MyFoodOrders({ host, base, email }: { host: string; base: string; email: string }) {
  const [orders, setOrders] = useState<{ order: FoodOrder; access_key: string }[]>();
  useEffect(() => {
    shopApi<{ order: FoodOrder; access_key: string }[]>(host, "/food-orders", { customer: email }).then(setOrders, () => setOrders([]));
  }, [host, email]);
  if (!orders || orders.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold text-slate-900">Your food orders</h2>
      <ul className="mt-3 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {orders.map(({ order: o, access_key }) => (
          <li key={o.id}>
            <Link href={`${base}/order/${o.id}?key=${encodeURIComponent(access_key)}`} className="flex items-center justify-between gap-4 px-5 py-3 text-sm hover:bg-slate-50">
              <span>
                <span className="font-semibold text-slate-900">#{o.number}</span>{" "}
                <span className="text-slate-500">
                  {new Date(o.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })} · {o.kind} · {money(o.total_cents)}
                </span>
              </span>
              <span className="text-slate-600">{LABEL[o.status]} →</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
