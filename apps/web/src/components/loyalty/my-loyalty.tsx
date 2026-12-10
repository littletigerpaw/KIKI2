"use client";

import { useEffect, useState } from "react";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";

interface Card {
  earn: "visit" | "dollar"; reward_at: number; reward_cents: number; balance: number;
  rewards: { code: string; initial_cents: number; balance_cents: number; at: string }[];
}

/** The customer's loyalty card on their account page: stamps so far, and their rewards' codes. */
export function MyLoyalty({ host, email, storeName }: { host: string; email: string; storeName: string }) {
  const [card, setCard] = useState<Card | null>();
  useEffect(() => {
    shopApi<Card>(host, "/loyalty", { customer: email }).then(setCard, () => setCard(null));
  }, [host, email]);
  if (!card) return null;
  const left = Math.max(card.reward_at - card.balance, 0);
  const unit = card.earn === "visit" ? (left === 1 ? "visit" : "visits") : (left === 1 ? "point" : "points");
  const live = card.rewards.filter((r) => r.balance_cents > 0);

  return (
    <section className="mt-6 rounded-2xl p-5 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-slate-900">Your {storeName} rewards</h2>
        <p className="text-sm text-slate-500">{left} more {unit} to {money(card.reward_cents)} off</p>
      </div>
      {card.reward_at <= 12 ? (
        <div className="mt-3 flex flex-wrap gap-2" aria-label={`${card.balance} of ${card.reward_at} stamps`}>
          {Array.from({ length: card.reward_at }, (_, i) => (
            <span key={i} className={`flex size-9 items-center justify-center rounded-full text-sm ${i < card.balance ? "bg-[var(--store)] text-white" : "bg-slate-100 text-slate-300 ring-1 ring-slate-200"}`}>
              {i < card.balance ? "★" : i === card.reward_at - 1 ? "🎁" : ""}
            </span>
          ))}
        </div>
      ) : (
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-[var(--store)]" style={{ width: `${Math.min((card.balance / card.reward_at) * 100, 100)}%` }} />
        </div>
      )}
      {live.length > 0 && (
        <div className="mt-4 space-y-2">
          {live.map((r) => (
            <div key={r.code} className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-sm ring-1 ring-emerald-200">
              <span>🎉 Reward: <span className="font-mono font-semibold">{r.code}</span></span>
              <span className="font-semibold text-emerald-800">{money(r.balance_cents)} to spend</span>
            </div>
          ))}
          <p className="text-xs text-slate-500">Use it like a gift card at checkout, or show the code at the counter.</p>
        </div>
      )}
    </section>
  );
}
