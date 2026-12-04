"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { shopApi } from "@/lib/shop-api";
import type { TicketOrder } from "@/lib/types";
import { dayIn, timeIn } from "@/lib/when";

export function MyTickets({ host, base, email, timeZone }: { host: string; base: string; email: string; timeZone: string }) {
  const [list, setList] = useState<{ order: TicketOrder; access_key: string }[]>();
  useEffect(() => {
    shopApi<{ order: TicketOrder; access_key: string }[]>(host, "/tickets", { customer: email }).then(setList, () => setList([]));
  }, [host, email]);
  if (!list || list.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold text-slate-900">Your trips & tickets</h2>
      <ul className="mt-3 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {list.map(({ order: o, access_key }) => (
          <li key={o.id}>
            <Link href={`${base}/ticket/${o.id}?key=${encodeURIComponent(access_key)}`} className="flex items-center justify-between gap-4 px-5 py-3 text-sm hover:bg-slate-50">
              <span>
                <span className="font-medium text-slate-900">{o.parent_name}</span>
                <span className="block text-slate-500">{dayIn(o.starts_at, timeZone, "short")} · {timeIn(o.starts_at, timeZone)} · {o.quantity} {o.quantity === 1 ? "ticket" : "tickets"}</span>
              </span>
              <span className={o.status === "confirmed" ? "text-slate-600" : "text-slate-400"}>
                {{ requested: "Waiting for confirmation", confirmed: "Tickets →", declined: "Not available", cancelled: "Cancelled" }[o.status]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
