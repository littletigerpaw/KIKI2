"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { BusinessContext, useBusiness } from "@/components/business-context";
import { Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { useEmail } from "@/lib/session";
import { currentStoreHost } from "@/lib/store";
import type { BusinessDetail } from "@/lib/types";
import { PosScreen } from "./pos-screen";

const noSubscribe = () => () => {};

/** KIKI Register: the full-screen counter app (made for a tablet; add it to the home screen). */
export function RegisterApp({ businessId }: { businessId: string }) {
  const router = useRouter();
  const email = useEmail();
  const storeHost = useSyncExternalStore(noSubscribe, currentStoreHost, () => null);
  useEffect(() => {
    if (email === null) router.replace(storeHost ? "/staff" : "/login");
  }, [email, storeHost, router]);
  if (!email) return <Loading />;
  return <Loaded key={businessId} businessId={businessId} email={email} />;
}

function Loaded({ businessId, email }: { businessId: string; email: string }) {
  const [loaded] = useState(() => api<BusinessDetail>(`/businesses/${businessId}`));
  const [override, setBusiness] = useState<BusinessDetail>();
  return (
    <BusinessContext.Provider value={{ loaded, override, setBusiness }}>
      <Suspense fallback={<Loading />}>
        <Frame email={email} />
      </Suspense>
    </BusinessContext.Provider>
  );
}

function Frame({ email }: { email: string }) {
  const { business } = useBusiness();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="flex min-h-screen flex-col bg-slate-100">
      <header className="flex h-14 items-center gap-4 bg-slate-900 px-4 text-white">
        <span className="rounded bg-indigo-500 px-2 py-0.5 text-xs font-bold tracking-wide">REGISTER</span>
        <span className="font-semibold">{business.name}</span>
        <span className="ml-auto text-sm text-slate-300">{now.toLocaleTimeString(undefined, { timeZone: business.timezone, hour: "numeric", minute: "2-digit" })} · {email}</span>
        <Link href={`/dashboard/${business.id}/in-person`} className="rounded-md bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">Today&apos;s sales</Link>
        <Link href={`/dashboard/${business.id}`} className="rounded-md bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">Dashboard</Link>
      </header>
      <main className="flex-1 p-4 sm:p-6">
        <PosScreen businessId={business.id} manager={business.role !== "staff"} />
      </main>
    </div>
  );
}
