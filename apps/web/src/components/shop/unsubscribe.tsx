"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorNote, Loading } from "@/components/ui";
import { shopApi } from "@/lib/shop-api";

interface Info { store: string; email: string; subscribed: boolean }

/** The unsubscribe link in every newsletter: one click, no sign-in, with a way to undo it. */
export function Unsubscribe({ host, base, token }: { host: string; base: string; token: string }) {
  const [info, setInfo] = useState<Info>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Opening the link unsubscribes right away (that's what people expect from it).
    shopApi<Info>(host, `/unsubscribe/${encodeURIComponent(token)}`, { method: "POST" }).then(setInfo, (e: Error) => setError(e.message));
  }, [host, token]);

  async function change(resubscribe: boolean) {
    setBusy(true);
    try {
      setInfo(await shopApi<Info>(host, `/unsubscribe/${encodeURIComponent(token)}${resubscribe ? "?resubscribe=true" : ""}`, { method: "POST" }));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-md px-6 py-24 text-center">
      {error ? <ErrorNote>{error}</ErrorNote> : !info ? <Loading /> : info.subscribed ? (
        <>
          <p className="text-4xl">💌</p>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">You&apos;re subscribed</h1>
          <p className="mt-2 text-slate-600">{info.email} gets news and offers from {info.store}.</p>
          <button disabled={busy} onClick={() => change(false)} className="mt-6 text-sm font-semibold text-slate-600 underline">Unsubscribe</button>
        </>
      ) : (
        <>
          <p className="text-4xl">👋</p>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">You&apos;re unsubscribed</h1>
          <p className="mt-2 text-slate-600">{info.email} won&apos;t get news and offers from {info.store} anymore. Order and booking emails still arrive as usual.</p>
          <div className="mt-6 flex justify-center gap-3">
            <button disabled={busy} onClick={() => change(true)} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">Oops, keep me subscribed</button>
            <Link href={base || "/"} className="rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white">Visit {info.store}</Link>
          </div>
        </>
      )}
    </div>
  );
}
