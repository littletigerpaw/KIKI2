"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import type { MemberPage } from "@/lib/types";
import { day, memberStatus, per } from "./status";
import { confirmAction } from "@/lib/dialog";

/** A member's own page: their membership card, what's included, and cancel/resume. */
export function MemberCard({ host, base, memberId, accessKey, storeName }: { host: string; base: string; memberId: string; accessKey: string; storeName: string }) {
  const path = `/members/${memberId}?key=${encodeURIComponent(accessKey)}`;
  const [m, setM] = useState<MemberPage>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => shopApi<MemberPage>(host, path).then(setM, (e: Error) => setError(e.message)), [host, path]);

  useEffect(() => {
    load();
  }, [load]);
  // Just back from paying: Stripe may take a moment to confirm, so check again shortly.
  useEffect(() => {
    if (m?.status !== "pending") return;
    const again = setTimeout(load, 2500);
    return () => clearTimeout(again);
  }, [m, load]);

  async function act(what: "cancel" | "resume") {
    if (what === "cancel" && !(await confirmAction(`Cancel your membership? It stays active until ${day(m?.renews_at ?? null)}, and you won't be charged again.`))) return;
    setBusy(true);
    setError(undefined);
    try {
      setM(await shopApi<MemberPage>(host, `/members/${memberId}/${what}?key=${encodeURIComponent(accessKey)}`, { method: "POST" }));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (error && !m) return <div className="mx-auto max-w-xl px-6 py-24"><ErrorNote>{error}</ErrorNote></div>;
  if (!m) return <Loading />;
  const [label, look] = memberStatus(m);
  const live = ["active", "trialing", "past_due", "test"].includes(m.status);
  return (
    <div className="mx-auto max-w-xl px-6 py-12">
      {m.status === "pending" ? (
        <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-slate-600">Confirming your payment with the bank…</p>
      ) : (
        <div className="overflow-hidden rounded-2xl bg-[var(--store)] p-6 text-white shadow-lg">
          <p className="text-sm opacity-80">{storeName}</p>
          <p className="mt-6 text-2xl font-bold">{m.plan_name}</p>
          <p className="mt-1">{m.name}</p>
          <div className="mt-6 flex items-end justify-between">
            <p className="font-mono text-lg tracking-widest">#{m.number}</p>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${look}`}>{label}</span>
          </div>
          {live && <CardCode number={m.number} />}
        </div>
      )}
      <p className="mt-3 text-center text-xs text-slate-500">Show this code at the front desk to check in (or tell them your member number).</p>
      {m.waiver_url && (
        <a href={m.waiver_url} className="mt-6 block rounded-xl bg-amber-50 px-4 py-3 text-left text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
            <span className="font-semibold">One more step: sign before you arrive ✍️</span>
            <span className="block">Please sign the membership form before your first visit.</span>
          </a>
      )}

      {m.perks.length > 0 && (
        <section className="mt-8">
          <h2 className="font-semibold text-slate-900">Included</h2>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
            {m.perks.map((p) => <li key={p} className="flex gap-2"><span className="text-[var(--store)]">✓</span>{p}</li>)}
          </ul>
        </section>
      )}

      <dl className="mt-8 grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-5 text-sm">
        <div><dt className="text-slate-500">Price</dt><dd className="font-semibold text-slate-900">{money(m.price_cents)}/{per(m.interval)}</dd></div>
        <div>
          <dt className="text-slate-500">{live ? (m.cancel_at_period_end ? "Active until" : "Next payment") : "Ended"}</dt>
          <dd className="font-semibold text-slate-900">{live ? day(m.renews_at) : day(m.ended_at)}</dd>
        </div>
        <div><dt className="text-slate-500">Member since</dt><dd className="font-semibold text-slate-900">{day(m.started_at) || "—"}</dd></div>
        <div><dt className="text-slate-500">Email</dt><dd className="truncate font-semibold text-slate-900">{m.email}</dd></div>
      </dl>
      {m.status === "past_due" && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Your last payment didn&apos;t go through. Stripe will email you a link to update your card.</p>}
      <ErrorNote>{error}</ErrorNote>
      <div className="mt-6 flex justify-center gap-6 text-sm">
        {live && !m.cancel_at_period_end && <button onClick={() => act("cancel")} disabled={busy} className="text-slate-500 hover:text-red-600">Cancel membership</button>}
        {live && m.cancel_at_period_end && (
          <button onClick={() => act("resume")} disabled={busy} className="rounded-lg bg-[var(--store)] px-4 py-2 font-semibold text-white">Keep my membership</button>
        )}
        {!live && m.status !== "pending" && <Link href={`${base}/memberships`} className="font-semibold text-[var(--store)]">See memberships</Link>}
      </div>
    </div>
  );
}

/** The signed-in customer's memberships, for their account page. */
export function MyMemberships({ host, base, email }: { host: string; base: string; email: string }) {
  const [list, setList] = useState<MemberPage[]>();
  useEffect(() => {
    shopApi<MemberPage[]>(host, "/members", { customer: email }).then(setList, () => setList([]));
  }, [host, email]);
  if (!list || list.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold text-slate-900">Your memberships</h2>
      <ul className="mt-3 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {list.map((m) => (
          <li key={m.id}>
            <Link href={`${base}/member/${m.id}?key=${encodeURIComponent(m.access_key)}`} className="flex items-center justify-between gap-4 px-5 py-3 text-sm hover:bg-slate-50">
              <span><span className="font-medium text-slate-900">{m.plan_name}</span><span className="block text-slate-500">#{m.number} · {money(m.price_cents)}/{per(m.interval)}</span></span>
              <span className="text-slate-600">{memberStatus(m)[0]} →</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}


/** The QR code the front desk scans to check the member in. */
function CardCode({ number }: { number: number }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let stale = false;
    QRCode.toDataURL(`KIKI-M-${number}`, { margin: 1, width: 280 }).then((url) => { if (!stale) setSrc(url); });
    return () => { stale = true; };
  }, [number]);
  return (
    <div className="mt-5 flex justify-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="Your member code" className="size-36 rounded-lg bg-white p-2" /> : <div className="size-36 rounded-lg bg-white/30" />}
    </div>
  );
}
