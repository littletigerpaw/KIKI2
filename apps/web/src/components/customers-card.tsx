"use client";

import Link from "next/link";
import { Card, ErrorNote, Loading } from "@/components/ui";
import type { Customer } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export function CustomersCard({ businessId, accountUrl }: { businessId: string; accountUrl?: string }) {
  const { data: customers, error } = useApi<Customer[]>(`/businesses/${businessId}/customers`);

  return (
    <Card
      title="Customers"
      description={
        accountUrl
          ? `Shoppers create an account on your site at ${accountUrl.replace(/^https?:\/\//, "")}.`
          : "Shoppers who create an account on your site."
      }
      action={<Link href={`/dashboard/${businessId}/customers`} className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">Customer book →</Link>}
    >
      {error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : !customers ? (
        <Loading />
      ) : customers.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No customer accounts yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {customers.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-800">{c.display_name}</p>
                <p className="truncate text-slate-500">{c.email}</p>
              </div>
              <span className="shrink-0 text-slate-400">
                Joined {new Date(c.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
