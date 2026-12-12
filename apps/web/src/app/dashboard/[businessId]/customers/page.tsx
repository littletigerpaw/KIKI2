"use client";

import { PersonProfiles } from "@/components/profiles/team-profiles";
import { ProgressNotes } from "@/components/progress/progress-notes";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";
import { ask } from "@/lib/dialog";

interface Person {
  email: string; name: string; phone: string | null; has_account: boolean; spent_cents: number; visits: number;
  first_seen: string; last_seen: string; sources: string[]; tags: string[];
}
interface Page { people: Person[]; total: number; tags: string[] }
interface Detail {
  person: Person; notes: string; notes_updated_by: string | null; no_shows: number; subscribed: boolean; pack_credits: number; memberships: string[];
  history: { source: string; at: string; title: string; cents: number; status: string; page: string }[];
}

const SOURCE: Record<string, [string, string]> = {
  online: ["Online", "🛍️"], pos: ["In store", "🏪"], food: ["Food", "🍽️"], tickets: ["Tickets", "🎟️"], rentals: ["Rentals", "🔑"],
  bookings: ["Bookings", "📅"], packs: ["Class packs", "🎫"], gift_cards: ["Gift cards", "🎁"], invoices: ["Invoices", "🧾"],
  membership: ["Membership", "⭐"], visit: ["Check-in", "✅"], account: ["Account", "👤"],
};
const BAD = new Set(["cancelled", "declined", "no_show", "canceled", "disabled", "incomplete_expired"]);
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function since(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days < 0) return "upcoming";
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  if (days < 365) return `${Math.floor(days / 30)} mo ago`;
  return `${Math.floor(days / 365)} yr ago`;
}

function Book() {
  const { business } = useBusiness();
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get("email");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState("recent");
  const { data, error, reload } = useApi<Page>(`/businesses/${business.id}/people?q=${encodeURIComponent(query)}&tag=${encodeURIComponent(tag)}&sort=${sort}`);
  const open = (email: string | null) => router.replace(`/dashboard/${business.id}/customers${email ? `?email=${encodeURIComponent(email)}` : ""}`, { scroll: false });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Customer book</h1>
          <p className="text-sm text-slate-500">Everyone who has bought, booked or signed up{data ? ` · ${data.total} ${data.total === 1 ? "person" : "people"}` : ""}</p>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); setQuery(q); }} className="flex flex-wrap gap-2">
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setQuery(""); }} placeholder="Search name, email or phone" className={`w-64 ${inputClass}`} />
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} className={`w-auto ${inputClass}`}>
            <option value="recent">Most recent</option><option value="spent">Top spenders</option><option value="visits">Most visits</option><option value="name">Name</option>
          </select>
          <Button type="button" variant="secondary" onClick={() => exportCsv(business.id, business.name)}>Export CSV</Button>
        </form>
      </div>
      {data && data.tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {["", ...data.tags].map((t) => (
            <button key={t || "all"} onClick={() => setTag(t)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${tag === t ? "bg-indigo-600 text-white ring-indigo-600" : "text-slate-700 ring-slate-300 hover:bg-slate-50"}`}>
              {t || "Everyone"}
            </button>
          ))}
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          {!data ? <div className="h-64 animate-pulse bg-slate-50" /> : data.people.length === 0 ? (
            <p className="px-6 py-16 text-center text-sm text-slate-500">{query || tag ? "Nobody matches." : "No customers yet. Everyone who buys, books or signs up shows here."}</p>
          ) : (
            <ul className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
              {data.people.map((p) => (
                <li key={p.email}>
                  <button onClick={() => open(p.email)} className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 ${selected === p.email ? "bg-indigo-50/60" : ""}`}>
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{p.name.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">
                        {p.name}
                        {p.tags.slice(0, 2).map((t) => <span key={t} className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200">{t}</span>)}
                      </span>
                      <span className="block truncate text-xs text-slate-500">{p.email} · {p.sources.map((s) => SOURCE[s]?.[1] ?? "").join(" ")}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold text-slate-900 tabular-nums">{money(p.spent_cents)}</span>
                      <span className="block text-xs text-slate-500">{p.visits} {p.visits === 1 ? "visit" : "visits"} · {since(p.last_seen)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          {selected ? <PersonPanel key={selected} businessId={business.id} email={selected} owner={business.role === "owner"} onClose={() => open(null)} onSaved={reload} />
            : <div className="hidden rounded-xl border-2 border-dashed border-slate-200 px-6 py-24 text-center text-sm text-slate-500 lg:block">Pick someone to see everything they&apos;ve bought and booked, and your team&apos;s notes.</div>}
        </section>
      </div>
    </div>
  );
}

function PersonPanel({ businessId, email, owner, onClose, onSaved }: { businessId: string; email: string; owner: boolean; onClose: () => void; onSaved: () => void }) {
  const { data, error, setData } = useApi<Detail>(`/businesses/${businessId}/people/${encodeURIComponent(email)}`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <div className="h-96 animate-pulse rounded-xl bg-slate-100" />;
  const p = data.person;

  return (
    <div className="space-y-4 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-start gap-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xl font-bold text-white">{p.name.charAt(0).toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-semibold text-slate-900">{p.name}</h2>
          <p className="truncate text-sm text-slate-600"><a href={`mailto:${p.email}`} className="hover:underline">{p.email}</a>{p.phone && <> · <a href={`tel:${p.phone}`} className="hover:underline">{p.phone}</a></>}</p>
          <p className="text-xs text-slate-500">{p.has_account ? "Has an account · " : "Guest · "}Customer since {day(p.first_seen)}{data.subscribed ? " · 💌 Gets your newsletter" : ""}</p>
        </div>
        <button onClick={onClose} className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">✕</button>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Spent", money(p.spent_cents)], ["Visits", String(p.visits)], ["Last visit", since(p.last_seen)],
          data.pack_credits ? ["Class credits", String(data.pack_credits)] : ["No-shows", String(data.no_shows)]].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-slate-50 px-3 py-2">
            <dt className="text-[11px] font-medium text-slate-500">{k}</dt>
            <dd className={`text-base font-semibold tabular-nums ${k === "No-shows" && data.no_shows > 0 ? "text-rose-700" : "text-slate-900"}`}>{v}</dd>
          </div>
        ))}
      </dl>
      {data.memberships.length > 0 && <p className="text-sm text-slate-700">⭐ Member: {data.memberships.join(", ")}</p>}
      {data.pack_credits > 0 && data.no_shows > 0 && <p className="text-sm text-rose-700">{data.no_shows} no-show{data.no_shows === 1 ? "" : "s"}</p>}

      <NotesBox businessId={businessId} email={email} detail={data} onSaved={(d) => { setData(d); onSaved(); }} />
      <PersonProfiles businessId={businessId} email={email} />
      <ProgressNotes businessId={businessId} target={{ email, student: data.person.name }} />

      <div>
        <h3 className="text-sm font-semibold text-slate-900">History</h3>
        <ol className="mt-2 max-h-[40vh] space-y-1 overflow-y-auto">
          {data.history.map((h, i) => {
            const [label, icon] = SOURCE[h.source] ?? [h.source, "•"];
            const row = (
              <span className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-slate-50">
                <span className="w-6 text-center" aria-hidden>{icon}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-medium ${BAD.has(h.status) ? "text-slate-400 line-through" : "text-slate-800"}`}>{h.title}</span>
                  <span className="block text-xs text-slate-500">{label} · {day(h.at)}{BAD.has(h.status) ? ` · ${h.status.replace("_", "-")}` : ""}</span>
                </span>
                {h.cents > 0 && <span className="text-sm font-semibold text-slate-900 tabular-nums">{money(h.cents)}</span>}
              </span>
            );
            return <li key={`${h.at}${h.title}${i}`}>{h.page ? <Link href={`/dashboard/${businessId}/${h.page}`}>{row}</Link> : row}</li>;
          })}
        </ol>
      </div>
      {owner && <EraseButton businessId={businessId} email={email} name={p.name} onDone={() => { onSaved(); onClose(); }} />}
    </div>
  );
}

/** The team's private notes and tags. Starts from what's saved; saving keeps what's being typed. */
function NotesBox({ businessId, email, detail, onSaved }: { businessId: string; email: string; detail: Detail; onSaved: (d: Detail) => void }) {
  const [notes, setNotes] = useState(detail.notes);
  const [tags, setTags] = useState(detail.person.tags);
  const [savedNotes, setSavedNotes] = useState(detail.notes);
  const [newTag, setNewTag] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const data = detail;
  const dirty = notes !== savedNotes;

  async function save(nextTags = tags) {
    setBusy(true);
    setSaveError(undefined);
    try {
      const out = await api<Detail>(`/businesses/${businessId}/people/${encodeURIComponent(email)}/notes`, { method: "PUT", body: JSON.stringify({ notes, tags: nextTags }) });
      setTags(out.person.tags);
      setSavedNotes(out.notes);
      onSaved(out);
    } catch (e) {
      setSaveError((e as Error).message);
    }
    setBusy(false);
  }

  return (
      <div className="rounded-lg bg-amber-50/60 p-3 ring-1 ring-amber-200">
        <p className="text-xs font-semibold text-amber-900">Team notes <span className="font-normal text-amber-800">· only your team sees these</span></p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">
              {t}<button onClick={() => { const next = tags.filter((x) => x !== t); setTags(next); save(next); }} aria-label={`Remove ${t}`} className="text-amber-500 hover:text-rose-600">×</button>
            </span>
          ))}
          <form onSubmit={(e) => { e.preventDefault(); if (!newTag.trim()) return; const next = [...tags, newTag.trim()]; setTags(next); setNewTag(""); save(next); }}>
            <input value={newTag} onChange={(e) => setNewTag(e.target.value)} maxLength={30} placeholder="+ tag (VIP, allergy…)" className="w-36 rounded-full border-0 bg-white px-2.5 py-0.5 text-xs ring-1 ring-amber-200 placeholder:text-amber-700/50 focus:ring-amber-400 focus:outline-none" />
          </form>
        </div>
        <textarea rows={3} maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Preferences, allergies, anything the team should know…"
          className="mt-2 block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm ring-1 ring-amber-200 focus:ring-2 focus:ring-amber-400 focus:outline-none" />
        <div className="mt-2 flex items-center gap-3">
          <Button onClick={() => save()} disabled={busy || !dirty} className="!px-3 !py-1.5 !text-xs">{busy ? "Saving…" : "Save notes"}</Button>
          {data.notes_updated_by && !dirty && <span className="text-xs text-amber-800">Last edited by {data.notes_updated_by}</span>}
        </div>
        <div className="mt-2"><ErrorNote>{saveError}</ErrorNote></div>
      </div>

  );
}

export default function CustomersPage() {
  return <Suspense><Book /></Suspense>;
}


/** Owners: delete this person's personal data (a privacy request). */
function EraseButton({ businessId, email, name, onDone }: { businessId: string; email: string; name: string; onDone: () => void }) {
  const [error, setError] = useState<string>();
  async function erase() {
    const typed = (await ask(`Delete ${name}'s personal data? Their name, email, phone, addresses and notes are removed from every order, booking and list. Amounts stay for your books; signed waivers are kept as your legal record. This can't be undone.\n\nType DELETE to confirm.`));
    if (typed !== "DELETE") return;
    try {
      await api(`/businesses/${businessId}/people/${encodeURIComponent(email)}`, { method: "DELETE" });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="border-t border-slate-100 pt-3">
      <button onClick={erase} className="text-xs font-medium text-slate-400 hover:text-rose-600">Delete their personal data (privacy request)…</button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

/** Everyone in the customer book as a spreadsheet. */
async function exportCsv(businessId: string, name: string) {
  const page = await api<Page>(`/businesses/${businessId}/people?sort=name&limit=500`);
  const esc = (v: string | number | null) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = [
    ["Name", "Email", "Phone", "Has account", "Spent", "Visits", "First seen", "Last seen", "Uses", "Tags"],
    ...page.people.map((p) => [p.name, p.email, p.phone, p.has_account ? "yes" : "no", (p.spent_cents / 100).toFixed(2), p.visits,
      p.first_seen.slice(0, 10), p.last_seen.slice(0, 10), p.sources.join(" "), p.tags.join(", ")]),
  ];
  const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-customers.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
