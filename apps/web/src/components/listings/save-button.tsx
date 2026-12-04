"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { PublicProperty } from "@/lib/types";

// Which homes this customer saved, loaded once per page and shared by every heart on it.
const cache = new Map<string, Promise<Set<string>>>();

export function SaveButton({ host, base, propertyId, large }: { host: string; base: string; propertyId: string; large?: boolean }) {
  const email = useCustomerEmail(host);
  const [saved, setSaved] = useState<boolean>();
  const [hint, setHint] = useState(false);

  useEffect(() => {
    if (!email) return;
    const key = `${host}:${email}`;
    if (!cache.has(key)) {
      cache.set(key, shopApi<PublicProperty[]>(host, "/saved", { customer: email }).then((list) => new Set(list.map((p) => p.id)), () => new Set<string>()));
    }
    cache.get(key)!.then((ids) => setSaved(ids.has(propertyId)));
  }, [host, email, propertyId]);

  async function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!email) return setHint(true);
    const next = !saved;
    setSaved(next);
    cache.get(`${host}:${email}`)?.then((ids) => (next ? ids.add(propertyId) : ids.delete(propertyId)));
    try {
      await shopApi(host, `/saved/${propertyId}`, { method: next ? "PUT" : "DELETE", customer: email });
    } catch {
      setSaved(!next);
    }
  }

  return (
    <span className="relative">
      <button
        onClick={toggle}
        aria-pressed={!!saved}
        aria-label={saved ? "Remove from saved homes" : "Save this home"}
        className={`flex items-center gap-1.5 rounded-full bg-white/95 shadow ring-1 ring-slate-200 ${large ? "px-4 py-2 text-sm font-semibold" : "size-9 justify-center"}`}
      >
        <span className={saved ? "text-red-500" : "text-slate-500"}>{saved ? "♥" : "♡"}</span>
        {large && (saved ? "Saved" : "Save")}
      </button>
      {hint && (
        <span className="absolute top-full right-0 z-10 mt-2 w-48 rounded-lg bg-white p-3 text-xs text-slate-600 shadow-lg ring-1 ring-slate-200">
          <Link href={`${base}/account`} className="font-semibold text-[var(--store)]">Sign in</Link> to save homes.
        </span>
      )}
    </span>
  );
}
