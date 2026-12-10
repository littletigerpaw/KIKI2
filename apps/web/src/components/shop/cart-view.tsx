"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { QuantityPicker } from "@/components/shop/add-to-cart";
import { ProductImage } from "@/components/shop/price";
import { Summary } from "@/components/shop/summary";
import { useQuote } from "@/components/shop/use-quote";
import type { StoreContext } from "@/components/store-shell";
import { Loading } from "@/components/ui";
import { replaceCart, setCode, setQuantity, useCart } from "@/lib/cart";
import { shopApi } from "@/lib/shop-api";
import { money } from "@/lib/money";

export function CartView({ host, base }: StoreContext) {
  const cart = useCart(host);
  const params = useSearchParams();
  const [linkNote, setLinkNote] = useState<string>();
  const restore = params.get("restore");
  const stop = params.get("stop");
  useEffect(() => {
    // From a cart reminder: put the saved cart back, or stop the reminders.
    if (restore) {
      shopApi<{ items: { product_id: string; variant_id: string | null; quantity: number }[]; code: string | null }>(host, `/carts/${encodeURIComponent(restore)}`)
        .then((saved) => { replaceCart(host, saved); setLinkNote("Your cart is back. Pick up where you left off."); }, (e: Error) => setLinkNote(e.message));
    } else if (stop) {
      shopApi(host, `/carts/${encodeURIComponent(stop)}/stop`, { method: "POST" })
        .then(() => setLinkNote("Done: you won't get cart reminders from us again."), (e: Error) => setLinkNote(e.message));
    }
  }, [host, restore, stop]);
  const { quote, error, empty } = useQuote(host, cart);
  const [code, setCodeText] = useState("");

  if (cart === undefined) return <Loading />;
  if (empty) {
    return (
      <div className="py-24 text-center">
        {linkNote && <p className="mx-auto mb-6 max-w-md rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">{linkNote}</p>}
        <h1 className="text-2xl font-bold text-slate-900">Your cart is empty</h1>
        <Link href={`${base}/products`} className="mt-4 inline-block font-semibold text-[var(--store)]">
          Start shopping →
        </Link>
      </div>
    );
  }

  function applyCode(e: FormEvent) {
    e.preventDefault();
    setCode(host, code);
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <h1 className="text-3xl font-bold text-slate-900">Your cart</h1>
      {linkNote && <p className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">{linkNote}</p>}
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      {!quote ? (
        <Loading />
      ) : (
        <div className="mt-8 grid gap-10 md:grid-cols-[1fr_320px]">
          <div>
            {quote.problems.map((p) => (
              <p key={p} className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
                {p}. We&apos;ve left it out of your total.
              </p>
            ))}
            <ul className="divide-y divide-slate-100 border-y border-slate-100">
              {quote.lines.map((line) => (
                <li key={`${line.product_id}:${line.variant_id}`} className="flex gap-4 py-5">
                  <ProductImage src={line.image_url} name={line.name} className="size-20 shrink-0 rounded-lg" />
                  <div className="flex flex-1 flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                      <Link href={`${base}/products/${line.product_id}`} className="font-medium text-slate-900">
                        {line.name}
                      </Link>
                      {line.variant_label && <p className="text-sm text-slate-600">{line.variant_label}</p>}
                      <p className="text-sm text-slate-500">
                        {money(line.unit_price_cents)}
                        {line.unit_price_cents < line.original_price_cents && (
                          <span className="ml-2 line-through">{money(line.original_price_cents)}</span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <QuantityPicker value={line.quantity} onChange={(n) => setQuantity(host, line.product_id, line.variant_id, n)} />
                      <span className="w-20 text-right font-semibold">{money(line.line_total_cents)}</span>
                      <button
                        onClick={() => setQuantity(host, line.product_id, line.variant_id, 0)}
                        className="text-sm text-slate-400 hover:text-red-600"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            {/* Items the store no longer sells stay out of the quote; let shoppers clear them. */}
            {cart.items
              .filter((i) => !quote.lines.some((l) => l.product_id === i.product_id && l.variant_id === (i.variant_id ?? null)))
              .map((i) => (
                <button
                  key={`${i.product_id}:${i.variant_id}`}
                  onClick={() => setQuantity(host, i.product_id, i.variant_id ?? null, 0)}
                  className="mt-3 block text-sm text-slate-500 underline"
                >
                  Remove unavailable item
                </button>
              ))}
          </div>

          <aside className="h-fit space-y-5 rounded-xl bg-slate-50 p-6">
            <form onSubmit={applyCode} className="flex gap-2">
              <input
                value={code}
                onChange={(e) => setCodeText(e.target.value)}
                placeholder={cart.code ?? "Discount code"}
                aria-label="Discount code"
                className="min-w-0 flex-1 rounded-lg border-0 px-3 py-2 text-sm uppercase ring-1 ring-slate-300"
              />
              <button className="rounded-lg bg-white px-3 text-sm font-semibold ring-1 ring-slate-300 hover:bg-slate-100">
                Apply
              </button>
            </form>
            {quote.code_error && cart.code && (
              <p className="-mt-3 text-sm text-red-600">
                {quote.code_error}.{" "}
                <button onClick={() => setCode(host, null)} className="underline">
                  Remove code
                </button>
              </p>
            )}
            {quote.discount_code && (
              <p className="-mt-3 text-sm text-green-700">
                {quote.discount_code} applied.{" "}
                <button onClick={() => setCode(host, null)} className="text-slate-500 underline">
                  Remove
                </button>
              </p>
            )}
            <Summary quote={quote} />
            <Link
              href={`${base}/checkout`}
              aria-disabled={quote.lines.length === 0}
              className={`block rounded-lg bg-[var(--store)] py-3 text-center font-semibold text-white hover:opacity-90 ${
                quote.lines.length === 0 ? "pointer-events-none opacity-50" : ""
              }`}
            >
              Checkout
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
