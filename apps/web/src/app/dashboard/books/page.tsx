"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { monthName, type BookClient } from "@/lib/books";

/** Every company whose books you keep (as bookkeeper, owner or admin), with what needs doing in each. */
export default function AllBooks() {
  const [clients, setClients] = useState<BookClient[] | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    api<BookClient[]>("/me/books").then(setClients, (e) => setError(e.message));
  }, []);
  if (error) return <div className="mx-auto max-w-4xl p-6"><ErrorNote>{error}</ErrorNote></div>;
  if (!clients) return <Loading />;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-semibold text-slate-900">📒 Books</h1>
      <p className="mt-1 text-slate-600">Sales, refunds, sales tax and monthly records for every company you look after.</p>
      {clients.length === 0 ? (
        <p className="mt-8 rounded-xl bg-white p-6 text-slate-600 shadow-sm ring-1 ring-slate-200">
          No companies yet. Ask a business owner to add you to their team as <strong>Bookkeeper</strong> (Store settings → Team).
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-3">Company</th><th className="px-4 py-3">Last closed</th><th className="px-4 py-3">Open months</th><th className="px-4 py-3">Tax not marked filed</th><th className="px-4 py-3">Records missing</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clients.map((c) => {
                const ok = c.open_months === 0 && c.tax_not_filed === 0 && c.missing_archives === 0;
                return (
                  <tr key={c.business_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{c.name}<span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-normal capitalize text-slate-500">{c.role}</span></td>
                    <td className="px-4 py-3 text-slate-600">{c.last_closed ? monthName(c.last_closed) : "None yet"}</td>
                    <td className={`px-4 py-3 tabular-nums ${c.open_months ? "font-semibold text-amber-700" : "text-slate-500"}`}>{c.open_months}</td>
                    <td className={`px-4 py-3 tabular-nums ${c.tax_not_filed ? "font-semibold text-amber-700" : "text-slate-500"}`}>{c.tax_not_filed}</td>
                    <td className={`px-4 py-3 tabular-nums ${c.missing_archives ? "font-semibold text-rose-700" : "text-slate-500"}`}>{c.missing_archives}</td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/dashboard/books/${c.business_id}`} className="rounded-md px-3 py-1.5 font-semibold text-indigo-600 ring-1 ring-indigo-200 hover:bg-indigo-50">{ok ? "Open ✓" : "Open →"}</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-xs text-slate-500">Counts cover the last 12 finished months. Records are made automatically after each month ends.</p>
    </div>
  );
}
