"use client";

import { useEffect, useState } from "react";
import { ProductImage } from "@/components/shop/price";
import { ErrorNote, Loading } from "@/components/ui";
import { shopApi } from "@/lib/shop-api";

interface Ask { store: string; name: string; subjects: { kind: string; id: string | null; name: string; image: string | null }[]; done: boolean }
const LABELS = ["", "Poor", "Fair", "Good", "Great", "Excellent"];

/** The page the review email links to: stars and a comment for each thing they bought. */
export function LeaveReview({ host, token }: { host: string; token: string }) {
  const [ask, setAsk] = useState<Ask>();
  const [ratings, setRatings] = useState<Record<number, number>>({});
  const [texts, setTexts] = useState<Record<number, string>>({});
  const [hover, setHover] = useState<[number, number]>();
  const [result, setResult] = useState<{ google_review_url: string | null }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    shopApi<Ask>(host, `/review-requests/${encodeURIComponent(token)}`).then(setAsk, (e: Error) => setError(e.message));
  }, [host, token]);

  async function send() {
    setBusy(true);
    setError(undefined);
    try {
      const body = { ratings: Object.entries(ratings).map(([i, r]) => ({ index: Number(i), rating: r, body: texts[Number(i)] ?? "" })) };
      setResult(await shopApi(host, `/review-requests/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify(body) }));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (error && !ask) return <div className="mx-auto max-w-xl px-6 py-24"><ErrorNote>{error}</ErrorNote></div>;
  if (!ask) return <Loading />;
  if (result || ask.done) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center">
        <p className="text-4xl">🙏</p>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">Thank you{ask.name ? `, ${ask.name.split(" ")[0]}` : ""}!</h1>
        <p className="mt-2 text-slate-600">{ask.done && !result ? "You've already left your review." : `Your review helps ${ask.store} and other customers.`}</p>
        {result?.google_review_url && (
          <div className="mt-8 rounded-2xl p-6 ring-1 ring-slate-200">
            <p className="font-semibold text-slate-900">Would you share it on Google too?</p>
            <p className="mt-1 text-sm text-slate-500">It&apos;s the biggest help for a small business. It takes a minute.</p>
            <a href={result.google_review_url} target="_blank" rel="noreferrer" className="mt-4 inline-block rounded-lg bg-[var(--store)] px-5 py-2.5 font-semibold text-white">Review us on Google ↗</a>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-xl px-6 py-12">
      <h1 className="text-2xl font-bold text-slate-900">How did we do{ask.name ? `, ${ask.name.split(" ")[0]}` : ""}?</h1>
      <p className="mt-1 text-slate-500">Rate {ask.subjects.length > 1 ? "what you bought" : "your experience"} with {ask.store}. Only your first name and last initial are shown.</p>
      <ul className="mt-8 space-y-6">
        {ask.subjects.map((s, i) => {
          const shown = hover?.[0] === i ? hover[1] : ratings[i] ?? 0;
          return (
            <li key={i} className="rounded-2xl p-5 ring-1 ring-slate-200">
              <div className="flex items-center gap-3">
                {s.image && <ProductImage src={s.image} name={s.name} className="size-12 shrink-0 rounded-lg" />}
                <p className="font-semibold text-slate-900">{s.name}</p>
              </div>
              <div className="mt-3 flex items-center gap-1" onMouseLeave={() => setHover(undefined)}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" aria-label={`${n} star${n > 1 ? "s" : ""}`} onMouseEnter={() => setHover([i, n])} onClick={() => setRatings({ ...ratings, [i]: n })}
                    className={`text-3xl leading-none transition ${n <= shown ? "text-amber-400" : "text-slate-300"}`}>★</button>
                ))}
                <span className="ml-2 text-sm text-slate-500">{LABELS[shown]}</span>
              </div>
              {ratings[i] && (
                <textarea rows={3} maxLength={2000} value={texts[i] ?? ""} onChange={(e) => setTexts({ ...texts, [i]: e.target.value })}
                  placeholder={ratings[i] >= 4 ? "What did you love? (optional)" : "What could be better? (optional)"} aria-label="Your review"
                  className="mt-3 w-full rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-[var(--store)]" />
              )}
            </li>
          );
        })}
      </ul>
      <ErrorNote>{error}</ErrorNote>
      <button onClick={send} disabled={busy || Object.keys(ratings).length === 0} className="mt-6 w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
        {busy ? "Sending…" : "Send review"}
      </button>
    </div>
  );
}
