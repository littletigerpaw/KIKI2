"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { MeContext } from "@/components/me-context";
import { ErrorNote } from "@/components/ui";
import { signOut, useEmail } from "@/lib/session";
import type { Me } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const email = useEmail();
  const params = useParams<{ businessId?: string }>();
  const { data: me, error, reload } = useApi<Me>(email ? "/me" : null);

  useEffect(() => {
    if (email === null) router.replace("/login");
  }, [email, router]);

  const current = me?.businesses.find((b) => b.id === params.businessId);

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-4 px-6">
          <Link href="/dashboard" className="text-xl font-bold tracking-tight text-indigo-600">
            KIKI
          </Link>
          {me && me.businesses.length > 0 && (
            <select
              aria-label="Switch business"
              value={current?.id ?? ""}
              onChange={(e) => router.push(e.target.value ? `/dashboard/${e.target.value}` : "/dashboard")}
              className="rounded-lg border-0 bg-slate-100 py-1.5 pl-3 pr-8 text-sm font-medium text-slate-700 focus:ring-2 focus:ring-indigo-600"
            >
              <option value="">All businesses</option>
              {me.businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <div className="ml-auto flex items-center gap-4 text-sm">
            <span className="hidden text-slate-500 sm:inline">{me?.display_name ?? email}</span>
            <button onClick={signOut} className="font-semibold text-slate-700 hover:text-slate-900">
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-10">
        {error ? (
          <ErrorNote>{error}</ErrorNote>
        ) : (
          <MeContext.Provider value={{ me, reload }}>{children}</MeContext.Provider>
        )}
      </main>
    </div>
  );
}
