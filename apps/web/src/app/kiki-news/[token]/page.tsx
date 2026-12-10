"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { API_URL } from "@/lib/config";

interface Preference { email: string; subscribed: boolean }

/** The link in KIKI's news emails: unsubscribe (or subscribe again). No sign-in needed. */
export default function KikiNewsPage({ params }: PageProps<"/kiki-news/[token]">) {
  const { token } = use(params);
  const [pref, setPref] = useState<Preference | null>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/kiki-news/${encodeURIComponent(token)}`).then((r) => (r.ok ? r.json() : null)).then(setPref).catch(() => setPref(null));
  }, [token]);

  async function set(subscribe: boolean) {
    setBusy(true);
    const r = await fetch(`${API_URL}/kiki-news/${encodeURIComponent(token)}?subscribe=${subscribe}`, { method: "POST" });
    if (r.ok) setPref(await r.json());
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-md px-6 py-20 text-center">
      <Link href="/" className="text-xl font-bold tracking-tight text-indigo-600">KIKI</Link>
      {pref === undefined ? <p className="mt-8 text-slate-500">Loading…</p> : pref === null ? (
        <p className="mt-8 text-slate-600">This link isn&apos;t valid anymore. You can manage emails from your KIKI dashboard.</p>
      ) : pref.subscribed ? (
        <>
          <h1 className="mt-8 text-xl font-semibold text-slate-900">Unsubscribe from KIKI news?</h1>
          <p className="mt-2 text-sm text-slate-600">{pref.email} will stop getting news about new features and tips. Important notices about your account (outages, changes to your plan) still arrive.</p>
          <button disabled={busy} onClick={() => set(false)} className="mt-6 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">Unsubscribe</button>
        </>
      ) : (
        <>
          <h1 className="mt-8 text-xl font-semibold text-slate-900">You&apos;re unsubscribed</h1>
          <p className="mt-2 text-sm text-slate-600">{pref.email} won&apos;t get KIKI news anymore. Notices about your account still arrive.</p>
          <button disabled={busy} onClick={() => set(true)} className="mt-6 text-sm font-medium text-indigo-600 hover:underline">Subscribe again</button>
        </>
      )}
    </main>
  );
}
