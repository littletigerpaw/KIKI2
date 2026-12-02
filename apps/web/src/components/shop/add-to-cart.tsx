"use client";

import Link from "next/link";
import { useState } from "react";
import { addToCart } from "@/lib/cart";

export function AddToCart({ host, base, productId, inStock }: { host: string; base: string; productId: string; inStock: boolean }) {
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  if (!inStock) {
    return <p className="rounded-lg bg-slate-100 px-4 py-3 text-center font-semibold text-slate-500">Sold out</p>;
  }
  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <QuantityPicker value={quantity} onChange={setQuantity} />
        <button
          onClick={() => {
            addToCart(host, productId, quantity);
            setAdded(true);
          }}
          className="flex-1 rounded-lg bg-[var(--store)] px-6 py-3 font-semibold text-white hover:opacity-90"
        >
          Add to cart
        </button>
      </div>
      {added && (
        <p className="text-sm text-slate-600">
          Added to your cart.{" "}
          <Link href={`${base}/cart`} className="font-semibold text-[var(--store)]">
            View cart →
          </Link>
        </p>
      )}
    </div>
  );
}

export function QuantityPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const button = "size-10 text-lg text-slate-600 hover:bg-slate-50 disabled:text-slate-300";
  return (
    <div className="flex items-center rounded-lg ring-1 ring-slate-300">
      <button type="button" aria-label="Fewer" className={button} onClick={() => onChange(value - 1)} disabled={value <= 1}>
        −
      </button>
      <span className="w-8 text-center text-sm font-semibold">{value}</span>
      <button type="button" aria-label="More" className={button} onClick={() => onChange(value + 1)} disabled={value >= 99}>
        +
      </button>
    </div>
  );
}
