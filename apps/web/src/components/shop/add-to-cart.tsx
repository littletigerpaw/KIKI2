"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Price } from "@/components/shop/price";
import { addToCart } from "@/lib/cart";
import { shopApi } from "@/lib/shop-api";
import { track } from "@/lib/tracking";
import type { PublicProduct } from "@/lib/types";

/** Price, option pickers (size, color...), quantity and "Add to cart" for one product. */
export function BuyBox({
  product,
  host,
  base,
  initialVariant,
}: {
  product: PublicProduct;
  host: string;
  base: string;
  initialVariant?: string;
}) {
  const hasOptions = product.options.length > 0;
  // Start on the combination in the link (ads and shopping feeds link to one), else the first in stock.
  const firstAvailable =
    product.variants.find((v) => v.id === initialVariant) ?? product.variants.find((v) => v.in_stock) ?? product.variants[0];
  const [chosen, setChosen] = useState<(string | null)[]>(
    hasOptions ? product.options.map((_, i) => firstAvailable?.values[i] ?? null) : [],
  );
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    track("ViewContent", { ids: [product.id], value_cents: product.sale_price_cents ?? product.price_cents });
  }, [product.id, product.price_cents, product.sale_price_cents]);

  const variant = hasOptions ? product.variants.find((v) => v.values.every((value, i) => value === chosen[i])) : undefined;
  const price = variant ?? product;
  const available = hasOptions ? !!variant?.in_stock : product.in_stock;

  // A choice is greyed out if no in-stock combination has it alongside the other current choices.
  const possible = (optionIndex: number, value: string) =>
    product.variants.some(
      (v) => v.in_stock && v.values[optionIndex] === value && v.values.every((x, i) => i === optionIndex || x === chosen[i]),
    );

  return (
    <div className="space-y-6">
      <div>
        <Price cents={price.price_cents} saleCents={price.sale_price_cents} large />
        {product.sale_name && <p className="mt-1 text-sm font-medium text-red-600">{product.sale_name}</p>}
      </div>

      {product.options.map((option, i) => (
        <fieldset key={option.name}>
          <legend className="text-sm font-medium text-slate-700">
            {option.name}
            {chosen[i] && <span className="font-normal text-slate-500">: {chosen[i]}</span>}
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {option.values.map((value) => {
              const selected = chosen[i] === value;
              const ok = possible(i, value);
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setChosen(chosen.map((c, j) => (j === i ? value : c)));
                    setAdded(false);
                  }}
                  className={`min-w-12 rounded-lg px-3 py-2 text-sm font-medium ring-1 transition ${
                    selected ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-800 ring-slate-300 hover:ring-slate-500"
                  } ${ok ? "" : "line-through opacity-50"}`}
                >
                  {value}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      {!available ? (
        <div className="space-y-3">
          <p className="rounded-lg bg-slate-100 px-4 py-3 text-center font-semibold text-slate-500">
            {hasOptions && !variant ? "This combination isn't available" : "Sold out"}
          </p>
          {(!hasOptions || variant) && <NotifyMe key={variant?.id ?? "p"} host={host} productId={product.id} variantId={variant?.id ?? null} />}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-3">
            <QuantityPicker value={quantity} onChange={setQuantity} />
            <button
              onClick={() => {
                addToCart(host, product.id, variant?.id ?? null, quantity);
                track("AddToCart", {
                  ids: [product.id],
                  quantity,
                  value_cents: (price.sale_price_cents ?? price.price_cents) * quantity,
                });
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


/** "Email me when it's back" for a sold-out product (or size/color). */
function NotifyMe({ host, productId, variantId }: { host: string; productId: string; variantId: string | null }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    setError(undefined);
    try {
      await shopApi(host, `/products/${productId}/notify`, { method: "POST", body: JSON.stringify({ email, variant_id: variantId }) });
      setState("done");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  }

  if (state === "done") return <p className="text-center text-sm font-medium text-emerald-700">We&apos;ll email you when it&apos;s back.</p>;
  return (
    <form onSubmit={submit} className="space-y-2">
      <p className="text-sm text-slate-600">Want it? We&apos;ll email you when it&apos;s back in stock.</p>
      <div className="flex gap-2">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Your email"
          className="min-w-0 flex-1 rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-[var(--store)] focus:outline-none" />
        <button type="submit" disabled={state === "busy"} className="shrink-0 rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
          {state === "busy" ? "…" : "Notify me"}
        </button>
      </div>
      {error && <p className="text-xs text-rose-700">{error}</p>}
    </form>
  );
}
