"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface Stats {
  today_sales_cents: number;
  today_orders: number;
  to_fulfil: number;
  customers: number;
  new_customers_week: number;
  last_7_days: { date: string; sales_cents: number; orders: number }[];
  low_stock: { product_id: string; name: string; variant_label: string | null; stock: number }[];
  newest_customers: { name: string; email: string; joined_at: string }[];
}

const dayName = (iso: string, style: "short" | "long" = "short") =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: style, ...(style === "long" ? { month: "short", day: "numeric" } : {}) });

/** Today at a glance, for businesses that sell online. */
export function StatsPanel({ businessId }: { businessId: string }) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data: stats, error } = useApi<Stats>(`/businesses/${businessId}/stats?tz=${encodeURIComponent(tz)}`);
  const root = `/dashboard/${businessId}`;

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!stats) return <Loading />;

  const tiles: { label: string; value: string; note?: string; href?: string; alert?: boolean }[] = [
    { label: "Sales today", value: money(stats.today_sales_cents) },
    { label: "Orders today", value: String(stats.today_orders) },
    { label: "To fulfil", value: String(stats.to_fulfil), href: `${root}/orders`, alert: stats.to_fulfil > 0 },
    {
      label: "Customers",
      value: stats.customers.toLocaleString(),
      note: stats.new_customers_week ? `+${stats.new_customers_week} this week` : undefined,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map((t) => {
          const body = (
            <>
              <p className="text-sm text-slate-500">{t.label}</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{t.value}</p>
              {t.note && <p className="mt-1 text-xs text-slate-500">{t.note}</p>}
              {t.alert && <p className="mt-1 text-xs font-medium text-amber-700">⚠ Waiting to ship →</p>}
            </>
          );
          const look = "block rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200";
          return t.href ? (
            <Link key={t.label} href={t.href} className={`${look} hover:ring-indigo-300`}>
              {body}
            </Link>
          ) : (
            <div key={t.label} className={look}>
              {body}
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card title="Sales, last 7 days" description="Cancelled orders aren't counted.">
          <WeekChart days={stats.last_7_days} />
        </Card>
        <div className="space-y-6">
          <Card title="Running low" description="5 or fewer left.">
            {stats.low_stock.length === 0 ? (
              <p className="text-sm text-slate-500">Everything is well stocked.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {stats.low_stock.map((i) => (
                  <li key={`${i.product_id}:${i.variant_label}`} className="flex items-center justify-between gap-3">
                    <Link href={`${root}/products/${i.product_id}`} className="min-w-0 truncate text-slate-800 hover:text-indigo-600">
                      {i.name}
                      {i.variant_label && <span className="text-slate-500"> · {i.variant_label}</span>}
                    </Link>
                    <span className={`shrink-0 font-medium ${i.stock === 0 ? "text-red-600" : "text-amber-700"}`}>
                      {i.stock === 0 ? "Sold out" : `${i.stock} left`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Newest customers">
            {stats.newest_customers.length === 0 ? (
              <p className="text-sm text-slate-500">No customer accounts yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {stats.newest_customers.map((c) => (
                  <li key={c.email} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate text-slate-800">{c.name}</span>
                    <span className="shrink-0 text-slate-400">
                      {new Date(c.joined_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

/** One series, so no legend: the card title names it. Each day shows its numbers on hover or focus. */
function WeekChart({ days }: { days: Stats["last_7_days"] }) {
  const [active, setActive] = useState<number>();
  const max = Math.max(...days.map((d) => d.sales_cents), 0);
  // A clean top for the scale: 1, 2 or 5 × a power of ten, in dollars.
  const top = (() => {
    if (max === 0) return 10000;
    const dollars = max / 100;
    const step = 10 ** Math.floor(Math.log10(dollars));
    return (([1, 2, 5, 10].map((m) => m * step).find((v) => v >= dollars) ?? 10 * step) * 100);
  })();
  const shown = active ?? days.length - 1;

  return (
    <div>
      <p className="text-sm text-slate-500" aria-live="polite">
        {dayName(days[shown].date, "long")}:{" "}
        <span className="font-semibold text-slate-900">{money(days[shown].sales_cents)}</span> from {days[shown].orders}{" "}
        {days[shown].orders === 1 ? "order" : "orders"}
      </p>
      <div className="mt-4 flex gap-3">
        <div className="flex h-44 flex-col justify-between pb-6 text-right text-xs text-slate-400" aria-hidden>
          <span>{money(top).replace(".00", "")}</span>
          <span>{money(top / 2).replace(".00", "")}</span>
          <span>$0</span>
        </div>
        <div className="relative flex-1">
          {/* Hairline gridlines at the top, middle and baseline. */}
          <div className="pointer-events-none absolute inset-x-0 top-2 bottom-6 flex flex-col justify-between" aria-hidden>
            <div className="border-t border-slate-100" />
            <div className="border-t border-slate-100" />
            <div className="border-t border-slate-200" />
          </div>
          <ul className="relative flex h-44 items-stretch" aria-hidden>
            {days.map((d, i) => (
              <li
                key={d.date}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(undefined)}
                className="flex flex-1 cursor-default flex-col items-center"
              >
                <div className="flex w-full flex-1 items-end justify-center pt-2">
                  <div
                    className={`w-6 rounded-t-[4px] transition-colors ${i === shown ? "bg-indigo-600" : "bg-indigo-300"}`}
                    style={{ height: `${(d.sales_cents / top) * 100}%`, minHeight: d.sales_cents > 0 ? 2 : 0 }}
                  />
                </div>
                <span className={`mt-1.5 h-4.5 text-xs ${i === shown ? "font-semibold text-slate-700" : "text-slate-400"}`}>
                  {dayName(d.date)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {/* The same numbers for screen readers and keyboard users. */}
      <table className="sr-only">
        <caption>Sales for each of the last 7 days</caption>
        <thead>
          <tr>
            <th>Day</th>
            <th>Sales</th>
            <th>Orders</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.date}>
              <td>{dayName(d.date, "long")}</td>
              <td>{money(d.sales_cents)}</td>
              <td>{d.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
