"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { shopApi } from "@/lib/shop-api";
import type { PublicProperty } from "@/lib/types";
import { price } from "./format";

interface MyInquiry {
  id: string;
  property_id: string | null;
  property_title: string | null;
  kind: string;
  status: string;
  created_at: string;
}

const STATUS: Record<string, string> = { new: "Sent", contacted: "Agent replied", showing: "Showing set", closed: "Closed" };

/** A customer's saved homes and the questions and showings they asked for. */
export function MyHomes({ host, base, email }: { host: string; base: string; email: string }) {
  const [saved, setSaved] = useState<PublicProperty[]>();
  const [asked, setAsked] = useState<MyInquiry[]>();
  useEffect(() => {
    shopApi<PublicProperty[]>(host, "/saved", { customer: email }).then(setSaved, () => setSaved([]));
    shopApi<MyInquiry[]>(host, "/inquiries", { customer: email }).then(setAsked, () => setAsked([]));
  }, [host, email]);

  return (
    <>
      <section className="mt-10">
        <h2 className="text-lg font-semibold text-slate-900">Saved homes</h2>
        {saved && saved.length === 0 && (
          <p className="mt-3 rounded-xl bg-slate-50 px-5 py-6 text-center text-sm text-slate-500">
            Tap ♡ on a listing to save it here. <Link href={`${base}/listings`} className="font-semibold text-[var(--store)]">Browse homes</Link>
          </p>
        )}
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
          {saved?.map((p) => (
            <li key={p.id}>
              <Link href={`${base}/listings/${p.id}`} className="flex items-center justify-between gap-4 px-5 py-3 text-sm hover:bg-slate-50">
                <span className="font-medium text-slate-900">{p.title}<span className="block font-normal text-slate-500">{p.address.city}</span></span>
                <span className="font-semibold">{price(p)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {asked && asked.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-slate-900">Your requests</h2>
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {asked.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                <span>
                  <span className="font-medium text-slate-900">{i.kind === "showing" ? "Showing request" : "Question"}</span>
                  <span className="text-slate-500"> · {i.property_title ?? "General"} · {new Date(i.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })}</span>
                </span>
                <span className="text-slate-600">{STATUS[i.status] ?? i.status}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
