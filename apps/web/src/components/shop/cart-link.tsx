"use client";

import Link from "next/link";
import { useCart } from "@/lib/cart";

export function CartLink({ host, base }: { host: string; base: string }) {
  const count = useCart(host)?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  return (
    <Link href={`${base}/cart`} className="flex items-center gap-1.5 text-slate-600 hover:text-slate-900">
      Cart
      {count > 0 && (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--store)] px-1.5 text-xs text-white">
          {count}
        </span>
      )}
    </Link>
  );
}
