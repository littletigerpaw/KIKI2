"use client";

import { useEffect, useState } from "react";
import { shopApi } from "@/lib/shop-api";
import { Stars } from "./stars";

interface Review { id: string; subject_name: string; rating: number; body: string; display_name: string; reply: string | null; created_at: string }
interface List { average: number; count: number; stars: Record<string, number>; reviews: Review[] }

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Reviews for one product/tour/event/service, or (no kind) the whole business. */
export function ReviewsSection({ host, kind, id, storeName, showSubject = false }: { host: string; kind?: string; id?: string; storeName: string; showSubject?: boolean }) {
  const [list, setList] = useState<List>();
  const [limit, setLimit] = useState(6);
  useEffect(() => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (kind) q.set("kind", kind);
    if (id) q.set("id", id);
    shopApi<List>(host, `/reviews?${q}`).then(setList, () => setList(undefined));
  }, [host, kind, id, limit]);

  if (!list || list.count === 0) return null;
  return (
    <section>
      <h2 className="text-xl font-bold text-slate-900">Reviews</h2>
      <div className="mt-3 flex flex-wrap items-center gap-6">
        <div>
          <p className="text-4xl font-bold text-slate-900">{list.average.toFixed(1)}</p>
          <Stars rating={list.average} />
          <p className="text-sm text-slate-500">{list.count} {list.count === 1 ? "review" : "reviews"}</p>
        </div>
        <div className="min-w-48 flex-1 space-y-1">
          {[5, 4, 3, 2, 1].map((s) => (
            <div key={s} className="flex items-center gap-2 text-xs text-slate-500">
              <span className="w-3">{s}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                <span className="block h-full bg-amber-400" style={{ width: `${(100 * (list.stars[s] ?? 0)) / list.count}%` }} />
              </span>
              <span className="w-6 text-right">{list.stars[s] ?? 0}</span>
            </div>
          ))}
        </div>
      </div>
      <ul className="mt-6 space-y-5">
        {list.reviews.map((r) => (
          <li key={r.id} className="border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2">
              <Stars rating={r.rating} size="text-sm" />
              <span className="text-sm font-semibold text-slate-900">{r.display_name}</span>
              <span className="rounded bg-green-50 px-1.5 text-[11px] font-medium text-green-700">Verified customer</span>
              <span className="text-xs text-slate-400">{day(r.created_at)}</span>
            </div>
            {showSubject && <p className="mt-1 text-xs text-slate-500">{r.subject_name}</p>}
            {r.body && <p className="mt-1.5 text-sm whitespace-pre-line text-slate-700">{r.body}</p>}
            {r.reply && (
              <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                <span className="font-semibold">{storeName} replied: </span>{r.reply}
              </div>
            )}
          </li>
        ))}
      </ul>
      {list.reviews.length < list.count && (
        <button onClick={() => setLimit(limit + 10)} className="mt-4 text-sm font-semibold text-[var(--store)]">Show more reviews</button>
      )}
    </section>
  );
}
