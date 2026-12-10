"use client";

import { useEffect, useState } from "react";
import type { Cart } from "@/lib/cart";
import { shopApi } from "@/lib/shop-api";
import type { Quote } from "@/lib/types";

/** Asks the store what the cart costs right now (sale prices, code, stock). */
export function useQuote(host: string, cart: Cart | undefined, delivery: "ship" | "pickup" = "ship") {
  const [quote, setQuote] = useState<Quote>();
  const [error, setError] = useState<string>();
  const empty = !cart || cart.items.length === 0;

  useEffect(() => {
    if (!cart || cart.items.length === 0) return;
    let cancelled = false;
    shopApi<Quote>(host, "/quote", { method: "POST", body: JSON.stringify({ ...cart, delivery }) }).then(
      (q) => !cancelled && (setQuote(q), setError(undefined)),
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [host, cart, delivery]);

  return { quote: empty ? undefined : quote, error, empty };
}
