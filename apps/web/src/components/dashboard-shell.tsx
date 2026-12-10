"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { MeContext } from "@/components/me-context";
import { ErrorNote } from "@/components/ui";
import { signOut, useEmail } from "@/lib/session";
import { currentStoreHost } from "@/lib/store";
import type { Me } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const noSubscribe = () => () => {};

/**
 * Two ways in:
 * - KIKI dashboard (localhost:3000/dashboard): owners see and switch between all their businesses.
 * - Store address (luna.kiki.localhost/dashboard, via Employee login): locked to that one store.
 */
export function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const email = useEmail();
  const params = useParams<{ businessId?: string }>();
  const storeHost = useSyncExternalStore(noSubscribe, currentStoreHost, () => null);
  const { data: me, error, reload } = useApi<Me>(email ? "/me" : null);

  const store = storeHost ? me?.businesses.find((b) => b.address === storeHost) : undefined;
  const current = me?.businesses.find((b) => b.id === params.businessId);

  useEffect(() => {
    if (email === null) router.replace(storeHost ? "/staff" : "/login");
    else if (store && params.businessId !== store.id) router.replace(`/dashboard/${store.id}`);
  }, [email, storeHost, store, params.businessId, router]);

  const notOnTeam = storeHost && me && !store;

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-6">
          {storeHost ? (
            <Link href={store ? `/dashboard/${store.id}` : "/staff"} className="flex items-center gap-2">
              <span className="font-semibold text-slate-900">{store?.name ?? "Employee dashboard"}</span>
              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-indigo-600 uppercase">
                KIKI
              </span>
            </Link>
          ) : (
            <Link href="/dashboard" className="text-xl font-bold tracking-tight text-indigo-600">
              KIKI
            </Link>
          )}
          {!storeHost && me && me.businesses.length > 0 && (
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
            {!storeHost && me?.kiki_admin && (
              <Link href="/dashboard/admin" className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-700">
                KIKI admin
              </Link>
            )}
            {storeHost && (
              <Link href="/" className="hidden text-slate-500 hover:text-slate-800 sm:inline">
                View store ↗
              </Link>
            )}
            <span className="hidden text-slate-500 sm:inline">{me?.display_name ?? email}</span>
            <button onClick={signOut} className="font-semibold text-slate-700 hover:text-slate-900">
              Sign out
            </button>
          </div>
        </div>
      </header>
      {!storeHost && <PlatformNotice />}
      <main className="mx-auto max-w-7xl px-6 py-10">
        {error ? (
          <ErrorNote>{error}</ErrorNote>
        ) : notOnTeam ? (
          <ErrorNote>This account isn&apos;t on this store&apos;s team. Sign out and use your work email.</ErrorNote>
        ) : (
          <MeContext.Provider value={{ me, reload }}>{children}</MeContext.Provider>
        )}
      </main>
    </div>
  );
}

/** KIKI's notice for every dashboard (set in KIKI admin → Health & jobs), e.g. planned maintenance. */
function PlatformNotice() {
  const { data } = useApi<{ message: string; level: "info" | "warning" } | null>("/notice");
  if (!data) return null;
  const look = data.level === "warning" ? "bg-amber-50 text-amber-900 border-amber-200" : "bg-sky-50 text-sky-900 border-sky-200";
  return <div role="status" className={`border-b px-6 py-2 text-center text-sm ${look}`}>{data.message}</div>;
}
