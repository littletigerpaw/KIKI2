"use client";

import Link from "next/link";
import { useMe } from "@/components/me-context";
import { Loading } from "@/components/ui";
import { INDUSTRY_ICONS } from "@/lib/industries";

export default function DashboardHome() {
  const { me } = useMe();
  if (!me) return <Loading />;

  if (me.businesses.length === 0 && me.kiki_admin) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-2xl font-semibold text-slate-900">You&apos;re signed in as a KIKI admin</h1>
        <Link href="/dashboard/admin" className="mt-6 inline-block rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">
          Open the KIKI admin
        </Link>
        <p className="mt-6 text-sm text-slate-500"><Link href="/dashboard/new" className="text-indigo-600 hover:underline">Or create a business</Link></p>
      </div>
    );
  }

  if (me.businesses.length === 0) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <div className="text-5xl">🏪</div>
        <h1 className="mt-6 text-2xl font-semibold text-slate-900">
          Welcome to KIKI{me.display_name ? `, ${me.display_name.split(" ")[0]}` : ""}
        </h1>
        <p className="mt-2 text-slate-600">
          Create your business to get a website, a web address and the tools for your industry.
        </p>
        <Link
          href="/dashboard/new"
          className="mt-8 inline-block rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Create your business
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-slate-900">Your businesses</h1>
        {me.kiki_admin && <Link href="/dashboard/admin" className="ml-auto mr-3 text-sm font-medium text-slate-600 hover:text-indigo-600">KIKI admin →</Link>}
        <Link
          href="/dashboard/new"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          New business
        </Link>
      </div>
      {me.businesses.some((b) => b.role !== "staff") && (
        <p className="mt-4 text-sm">
          <Link href="/dashboard/books" className="font-medium text-indigo-600 hover:underline">📒 Books for all your companies (sales, tax and monthly records) →</Link>
        </p>
      )}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {me.businesses.map((b) => (
          <li key={b.id}>
            <Link
              href={b.role === "bookkeeper" ? `/dashboard/books/${b.id}` : `/dashboard/${b.id}`}
              className="flex items-center gap-4 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:ring-indigo-300"
            >
              <span className="flex size-12 items-center justify-center rounded-lg bg-slate-100 text-2xl">
                {INDUSTRY_ICONS[b.industry] ?? "✨"}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-slate-900">{b.name}</span>
                <span className="block truncate text-sm text-slate-500">{b.address}</span>
              </span>
              <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-600">
                {b.role}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
