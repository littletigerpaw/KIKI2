"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { Stars } from "./stars";

interface TeamReview {
  id: string; subject_kind: string; subject_name: string; rating: number; body: string; display_name: string; email: string;
  reply: string | null; status: "published" | "hidden"; hidden_reason: string | null; created_at: string;
}
interface Page { average: number; count: number; stars: Record<string, number>; requests_sent: number; google_review_url: string | null; reviews: TeamReview[] }

const REASONS: [string, string][] = [["spam", "Spam or fake"], ["abuse", "Abusive or hateful"], ["private_info", "Shares private details"], ["off_topic", "Not about this business"]];
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export function ReviewsManager({ businessId, manager }: { businessId: string; manager: boolean }) {
  const [rating, setRating] = useState<number>();
  const [show, setShow] = useState("all");
  const q = new URLSearchParams({ show, ...(rating ? { rating: String(rating) } : {}) });
  const { data, error, reload } = useApi<Page>(`/businesses/${businessId}/reviews?${q}`);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Card>
          <p className="text-sm text-slate-500">Average rating</p>
          <p className="text-4xl font-bold text-slate-900">{data.count ? data.average.toFixed(1) : "–"}</p>
          <Stars rating={data.average} />
          <p className="mt-1 text-sm text-slate-500">{data.count} {data.count === 1 ? "review" : "reviews"} · {data.requests_sent} {data.requests_sent === 1 ? "customer" : "customers"} asked</p>
          <div className="mt-4 space-y-1">
            {[5, 4, 3, 2, 1].map((s) => (
              <button key={s} onClick={() => setRating(rating === s ? undefined : s)} className={`flex w-full items-center gap-2 rounded px-1 text-xs ${rating === s ? "bg-amber-50" : ""}`}>
                <span className="w-3 text-slate-500">{s}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full bg-amber-400" style={{ width: `${data.count ? (100 * (data.stars[s] ?? 0)) / data.count : 0}%` }} /></span>
                <span className="w-6 text-right text-slate-500">{data.stars[s] ?? 0}</span>
              </button>
            ))}
          </div>
        </Card>
        <Card title="How reviews work" description="KIKI emails each customer once their purchase is finished: an order delivered, a food order completed, a tour, event or appointment over. Only real customers can review, and reviews appear on your site straight away.">
          {manager && <GoogleLink businessId={businessId} current={data.google_review_url} onSaved={reload} />}
        </Card>
      </div>

      <Card
        title={rating ? `${rating}-star reviews` : "Reviews"}
        action={
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            {[["all", "All"], ["unanswered", "Needs a reply"], ["hidden", "Hidden"]].map(([v, label]) => (
              <button key={v} onClick={() => setShow(v)} className={`rounded-md px-3 py-1 ${show === v ? "bg-white shadow-sm" : "text-slate-500"}`}>{label}</button>
            ))}
          </div>
        }
      >
        {data.reviews.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
            {data.count === 0 ? "No reviews yet. They'll arrive as customers finish their purchases." : "No reviews here."}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.reviews.map((r) => <ReviewRow key={r.id} businessId={businessId} r={r} manager={manager} onChange={reload} />)}
          </ul>
        )}
      </Card>
    </div>
  );
}

function ReviewRow({ businessId, r, manager, onChange }: { businessId: string; r: TeamReview; manager: boolean; onChange: () => void }) {
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState(r.reply ?? "");
  const [hiding, setHiding] = useState(false);
  const [error, setError] = useState<string>();
  const path = `/businesses/${businessId}/reviews/${r.id}`;

  async function run(action: string, body?: object) {
    setError(undefined);
    try {
      await api(`${path}/${action}`, { method: "POST", body: body ? JSON.stringify(body) : undefined });
      setReplying(false);
      setHiding(false);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <li className={`py-4 ${r.status === "hidden" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Stars rating={r.rating} size="text-sm" />
        <span className="text-sm font-semibold text-slate-900">{r.display_name}</span>
        <span className="text-xs text-slate-500">{r.email} · {day(r.created_at)}</span>
        {r.status === "hidden" && <span className="rounded bg-slate-100 px-1.5 text-xs text-slate-600">Hidden: {REASONS.find(([k]) => k === r.hidden_reason)?.[1]}</span>}
      </div>
      <p className="mt-0.5 text-xs text-slate-500">{r.subject_name}</p>
      {r.body && <p className="mt-1.5 text-sm whitespace-pre-line text-slate-700">{r.body}</p>}
      {r.reply && !replying && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700"><span className="font-semibold">Your reply: </span>{r.reply}</p>}
      {replying && (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); run("reply", { reply }); }} className="mt-2 space-y-2">
          <textarea rows={3} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={r.rating <= 3 ? "Thank them, say sorry, and explain what you'll do about it." : "Thank them for the kind words."} className={inputClass} />
          <div className="flex gap-2"><Button type="submit">Post reply</Button><Button type="button" variant="secondary" onClick={() => setReplying(false)}>Cancel</Button></div>
          <p className="text-xs text-slate-500">Replies are public, under the review.</p>
        </form>
      )}
      {hiding && (
        <div className="mt-2 rounded-lg bg-amber-50 p-3 text-sm">
          <p className="text-amber-900">Hide only for one of these reasons. Hiding honest negative reviews isn&apos;t allowed (US FTC rule on consumer reviews); reply to them instead.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {REASONS.map(([k, label]) => <button key={k} onClick={() => run("hide", { reason: k })} className="rounded-md bg-white px-2.5 py-1 text-xs font-medium ring-1 ring-amber-200 hover:bg-amber-100">{label}</button>)}
            <button onClick={() => setHiding(false)} className="text-xs text-slate-500">Cancel</button>
          </div>
        </div>
      )}
      {manager && !replying && !hiding && (
        <div className="mt-2 flex gap-4 text-xs font-medium">
          <button onClick={() => setReplying(true)} className="text-indigo-600">{r.reply ? "Edit reply" : "Reply"}</button>
          {r.status === "published" ? <button onClick={() => setHiding(true)} className="text-slate-400 hover:text-slate-700">Hide</button>
            : <button onClick={() => run("show")} className="text-slate-500">Show again</button>}
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
    </li>
  );
}

function GoogleLink({ businessId, current, onSaved }: { businessId: string; current: string | null; onSaved: () => void }) {
  const [url, setUrl] = useState(current ?? "");
  const [msg, setMsg] = useState<string>();

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/businesses/${businessId}/review-settings`, { method: "PUT", body: JSON.stringify({ google_review_url: url.trim() || null }) });
      setMsg("Saved.");
      onSaved();
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  return (
    <form onSubmit={save} className="space-y-2">
      <p className="text-sm font-medium text-slate-700">Your Google review link (optional)</p>
      <p className="text-xs text-slate-500">Customers who leave 4 or 5 stars are invited to post on Google too. Find the link in your Google Business Profile → &quot;Ask for reviews&quot;.</p>
      <div className="flex gap-2">
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://g.page/r/…/review" aria-label="Google review link" className={inputClass} />
        <Button type="submit" variant="secondary">Save</Button>
      </div>
      {msg && <p className="text-xs text-slate-600">{msg}</p>}
    </form>
  );
}
