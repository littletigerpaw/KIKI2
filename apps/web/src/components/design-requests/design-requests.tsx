"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { API_URL } from "@/lib/config";
import { ask } from "@/lib/dialog";
import { money, toCents, toDollars } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import { useApi } from "@/lib/use-api";

// ---------- The store ----------

interface FormConfig { intro: string; min_age: number | null; sizes: string[]; colors: Record<string, string> }
const MAX_PHOTOS = 6;

async function uploadReference(host: string, file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/shop/uploads?host=${encodeURIComponent(host)}`, { method: "POST", body });
  } catch {
    throw new ApiError(0, "Can't reach the store right now. Please try again.");
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, typeof data.detail === "string" ? data.detail : `Couldn't add that photo (${res.status})`);
  }
  return (await res.json()).url;
}

/** The customer's form: their idea, placement, size, style and reference photos. */
export function DesignRequestForm({ host, storeName }: { host: string; storeName: string }) {
  const [config, setConfig] = useState<FormConfig | null>();
  const [v, setV] = useState({ name: "", email: "", phone: "", idea: "", placement: "", size: "", color: "", artist: "", budget: "", of_age: false });
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<number | null>(null);

  useEffect(() => {
    shopApi<FormConfig>(host, "/design-requests").then(setConfig, () => setConfig(null));
  }, [host]);
  if (config === undefined) return <Loading />;
  if (!config) return <p className="mx-auto max-w-xl px-6 py-24 text-center text-slate-600">{storeName} isn&apos;t taking design requests online right now.</p>;
  if (sent !== null) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <p className="text-4xl" aria-hidden>✍️</p>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">Thanks! We got your idea.</h1>
        <p className="mt-2 text-slate-600">Request #{sent}. An artist will look it over and email you, usually within a few days.</p>
      </div>
    );
  }

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setV({ ...v, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setError(undefined);
    setUploading(true);
    try {
      for (const f of Array.from(files).slice(0, MAX_PHOTOS - photos.length)) {
        const url = await uploadReference(host, f);
        setPhotos((p) => [...p, url]);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const out = await shopApi<{ number: number }>(host, "/design-requests", { method: "POST", body: JSON.stringify({ ...v, phone: v.phone.trim() || null, photos }) });
      setSent(out.number);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <div className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-3xl font-bold text-slate-900">Request a design</h1>
      <p className="mt-2 text-slate-600">{config.intro}</p>
      <form onSubmit={submit} className="mt-8 space-y-5">
        <label className={label}>Your idea
          <textarea required minLength={10} maxLength={4000} rows={5} value={v.idea} onChange={set("idea")} placeholder="What would you like? Style, meaning, anything we should know." className={`mt-1 ${inputClass}`} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Where on your body?<input maxLength={80} value={v.placement} onChange={set("placement")} placeholder="e.g. inner forearm" className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Size
            <select value={v.size} onChange={set("size")} className={`mt-1 ${inputClass}`}>
              <option value="">Not sure</option>
              {config.sizes.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className={label}>Color or black &amp; grey?
            <select value={v.color} onChange={set("color")} className={`mt-1 ${inputClass}`}>
              <option value="">–</option>
              {Object.entries(config.colors).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label className={label}>Artist you&apos;d like <span className="font-normal text-slate-500">(optional)</span><input maxLength={80} value={v.artist} onChange={set("artist")} className={`mt-1 ${inputClass}`} /></label>
          <label className={`${label} sm:col-span-2`}>Budget <span className="font-normal text-slate-500">(optional)</span><input maxLength={60} value={v.budget} onChange={set("budget")} placeholder="e.g. around $400" className={`mt-1 ${inputClass}`} /></label>
        </div>
        <div>
          <p className={label}>Reference photos <span className="font-normal text-slate-500">(up to {MAX_PHOTOS})</span></p>
          <div className="mt-2 flex flex-wrap gap-3">
            {photos.map((u) => (
              <div key={u} className="relative">
                <img src={u} alt="Reference" className="size-24 rounded-lg object-cover ring-1 ring-slate-200" />
                <button type="button" onClick={() => setPhotos(photos.filter((x) => x !== u))} aria-label="Remove photo"
                  className="absolute -right-2 -top-2 size-6 rounded-full bg-white text-sm text-slate-600 shadow ring-1 ring-slate-200">×</button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <label className={`flex size-24 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-xs text-slate-500 hover:border-[var(--store)] ${uploading ? "pointer-events-none opacity-60" : ""}`}>
                <span className="text-xl" aria-hidden>+</span>{uploading ? "Adding…" : "Add photos"}
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              </label>
            )}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={label}>Name<input required maxLength={120} autoComplete="name" value={v.name} onChange={set("name")} className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Email<input required type="email" autoComplete="email" value={v.email} onChange={set("email")} className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Phone <span className="font-normal text-slate-500">(optional)</span><input type="tel" autoComplete="tel" value={v.phone} onChange={set("phone")} className={`mt-1 ${inputClass}`} /></label>
        </div>
        {config.min_age && (
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" required checked={v.of_age} onChange={set("of_age")} /> I&apos;m {config.min_age} or older</label>
        )}
        <ErrorNote>{error}</ErrorNote>
        <button type="submit" disabled={busy || uploading} className="w-full rounded-lg bg-[var(--store)] px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Sending…" : "Send my idea"}</button>
      </form>
    </div>
  );
}

// ---------- The team ----------

interface Request {
  id: string; number: number; name: string; email: string; phone: string | null; idea: string; placement: string; size: string; color: string;
  artist: string; budget: string; photos: string[]; status: string; quote_id: string | null; notes: string | null; created_at: string;
  deposit: string | null; deposit_cents: number | null;
}
interface Settings { intro: string; deposit_cents: number; min_age: number | null }

const STATUSES: [string, string, string][] = [
  ["new", "New", "bg-amber-50 text-amber-800"], ["consult", "Consultation", "bg-indigo-50 text-indigo-700"], ["quoted", "Deposit sent", "bg-sky-50 text-sky-700"],
  ["booked", "Booked", "bg-emerald-50 text-emerald-700"], ["done", "Done", "bg-slate-100 text-slate-600"], ["declined", "Declined", "bg-slate-100 text-slate-500"],
];
const COLORS: Record<string, string> = { black_grey: "Black & grey", color: "Color", not_sure: "Not sure" };

export function DesignRequests({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data, reload, setData } = useApi<Request[]>(`/businesses/${businessId}/design-requests`);
  const [filter, setFilter] = useState("open");
  const [openId, setOpenId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  if (!data) return <Loading />;
  const shown = data.filter((r) => (filter === "open" ? !["done", "declined"].includes(r.status) : filter === "all" || r.status === filter));
  const replace = (r: Request) => setData(data.map((x) => (x.id === r.id ? r : x)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Design requests</h1>
          <p className="text-sm text-slate-500">Ideas customers sent from your site. Invite them to a consultation, send a deposit, then book the session.</p>
        </div>
        {manager && <Button variant="secondary" onClick={() => setShowSettings(!showSettings)}>Settings</Button>}
      </div>
      {showSettings && <RequestSettings businessId={businessId} onDone={() => setShowSettings(false)} />}
      <div className="flex flex-wrap gap-1 text-sm">
        {[["open", "Open"], ...STATUSES.map(([k, l]) => [k, l]), ["all", "All"]].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1 ${filter === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            {l}{k !== "all" && k !== "open" ? ` (${data.filter((r) => r.status === k).length})` : ""}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-slate-200 px-6 py-16 text-center text-sm text-slate-500">
          {data.length ? "Nothing here." : "No requests yet. Customers send them from the “Request a design” page on your site."}
        </p>
      ) : (
        <div className="space-y-3">
          {shown.map((r) => (
            <RequestCard key={r.id} businessId={businessId} r={r} open={openId === r.id} manager={manager}
              onToggle={() => setOpenId(openId === r.id ? null : r.id)} onChange={replace} reload={reload} />
          ))}
        </div>
      )}
    </div>
  );
}

function RequestCard({ businessId, r, open, manager, onToggle, onChange, reload }: {
  businessId: string; r: Request; open: boolean; manager: boolean; onToggle: () => void; onChange: (r: Request) => void; reload: () => void;
}) {
  const [error, setError] = useState<string>();
  const [notes, setNotes] = useState(r.notes ?? "");
  const [depositOpen, setDepositOpen] = useState(false);
  const [big, setBig] = useState<string | null>(null);
  const path = `/businesses/${businessId}/design-requests/${r.id}`;
  const [, label, look] = STATUSES.find(([k]) => k === r.status) ?? STATUSES[0];

  async function call(sub: string, body: object) {
    setError(undefined);
    try {
      onChange(await api<Request>(`${path}${sub}`, { method: sub ? "POST" : "PUT", body: JSON.stringify(body) }));
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function invite() {
    const message = await ask(`Invite ${r.name} to book a consultation? Add a note if you like.`, { placeholder: "Love this idea! Let's talk placement.", okLabel: "Send invite" });
    if (message !== null) call("/consult", { message });
  }
  async function decline() {
    const message = await ask(`Decline ${r.name}'s request? They'll get a polite email. Add a reason if you like.`, { okLabel: "Decline" });
    if (message !== null) call("/decline", { message });
  }

  const what = [r.placement, r.size, COLORS[r.color]].filter(Boolean).join(" · ");
  return (
    <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <button onClick={onToggle} className="flex w-full items-center gap-4 p-4 text-left">
        {r.photos[0] ? <img src={r.photos[0]} alt="" className="size-14 shrink-0 rounded-lg object-cover" /> : <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xl" aria-hidden>✍️</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-slate-900">#{r.number} {r.name}</span>
          <span className="block truncate text-sm text-slate-500">{what || r.idea}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>{label}</span>
          <span className="mt-1 block text-xs text-slate-400">{new Date(r.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
        </span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-slate-100 p-4 text-sm">
          <p className="whitespace-pre-line text-slate-800">{r.idea}</p>
          <dl className="grid gap-x-6 gap-y-1 text-slate-600 sm:grid-cols-2">
            {r.placement && <div><dt className="inline font-medium text-slate-800">Placement: </dt><dd className="inline">{r.placement}</dd></div>}
            {r.size && <div><dt className="inline font-medium text-slate-800">Size: </dt><dd className="inline">{r.size}</dd></div>}
            {r.color && <div><dt className="inline font-medium text-slate-800">Style: </dt><dd className="inline">{COLORS[r.color]}</dd></div>}
            {r.artist && <div><dt className="inline font-medium text-slate-800">Artist: </dt><dd className="inline">{r.artist}</dd></div>}
            {r.budget && <div><dt className="inline font-medium text-slate-800">Budget: </dt><dd className="inline">{r.budget}</dd></div>}
            <div><dt className="inline font-medium text-slate-800">Contact: </dt><dd className="inline"><a href={`mailto:${r.email}`} className="text-indigo-600">{r.email}</a>{r.phone && <> · <a href={`tel:${r.phone}`} className="text-indigo-600">{r.phone}</a></>}</dd></div>
          </dl>
          {r.photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {r.photos.map((u) => <button key={u} onClick={() => setBig(u)}><img src={u} alt="Reference" className="size-24 rounded-lg object-cover ring-1 ring-slate-200 hover:ring-indigo-400" /></button>)}
            </div>
          )}
          {big && (
            <div role="dialog" aria-label="Reference photo" className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6" onClick={() => setBig(null)}>
              <img src={big} alt="Reference" className="max-h-full max-w-full object-contain" />
            </div>
          )}
          {r.deposit && (
            <p className={`rounded-lg px-3 py-2 ${r.deposit === "accepted" ? "bg-emerald-50 text-emerald-800" : "bg-sky-50 text-sky-800"}`}>
              Deposit of {money(r.deposit_cents ?? 0)}: {r.deposit === "accepted" ? "paid ✓" : r.deposit === "sent" ? "waiting for them to pay" : r.deposit}
              {r.quote_id && <a href={`/dashboard/${businessId}/invoices`} className="ml-2 font-medium underline">Quotes &amp; invoices</a>}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!["declined", "done"].includes(r.status) && <Button variant="secondary" onClick={invite}>Invite to a consultation</Button>}
            {manager && !["declined", "done"].includes(r.status) && !(r.deposit && ["sent", "accepted"].includes(r.deposit)) && (
              <Button variant="secondary" onClick={() => setDepositOpen(!depositOpen)}>Ask for a deposit</Button>
            )}
            {!["declined", "done"].includes(r.status) && <Button variant="secondary" onClick={decline}>Decline</Button>}
            <select value={r.status} onChange={(e) => call("", { status: e.target.value })} aria-label="Status" className="rounded-lg border-0 py-1.5 pl-3 pr-8 text-sm ring-1 ring-slate-300">
              {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          {depositOpen && <DepositForm businessId={businessId} r={r} onSent={(x) => { onChange(x); setDepositOpen(false); reload(); }} />}
          <label className="block text-xs font-semibold text-slate-700">Team notes <span className="font-normal text-slate-500">· only your team sees these</span>
            <textarea rows={2} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (r.notes ?? "") && call("", { notes })}
              placeholder="Sketch ideas, session dates, who's taking it…" className={`mt-1 font-normal ${inputClass}`} />
          </label>
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </div>
  );
}

function DepositForm({ businessId, r, onSent }: { businessId: string; r: Request; onSent: (r: Request) => void }) {
  const { data: s } = useApi<Settings>(`/businesses/${businessId}/design-requests/settings`);
  const [amount, setAmount] = useState<string>();
  const [estimate, setEstimate] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const value = amount ?? (s ? toDollars(s.deposit_cents) : "");

  async function send(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(value);
    if (!cents) return setError("Enter the deposit amount");
    setBusy(true);
    setError(undefined);
    try {
      onSent(await api<Request>(`/businesses/${businessId}/design-requests/${r.id}/deposit`, { method: "POST", body: JSON.stringify({ amount_cents: cents, estimate }) }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={send} className="space-y-2 rounded-lg bg-slate-50 p-3">
      <div className="flex flex-wrap gap-3">
        <label className="text-xs font-medium text-slate-700">Deposit ($)<input inputMode="decimal" value={value} onChange={(e) => setAmount(e.target.value)} className={`mt-1 w-28 ${inputClass}`} /></label>
        <label className="min-w-0 flex-1 text-xs font-medium text-slate-700">Estimate for them (optional)
          <input maxLength={1000} value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder="About 3 hours, roughly $450 in total" className={`mt-1 ${inputClass}`} />
        </label>
      </div>
      <p className="text-xs text-slate-500">{r.name} gets an email to pay online. It goes toward the final price and shows in Quotes &amp; invoices.</p>
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" disabled={busy} className="!py-1.5 !text-xs">{busy ? "Sending…" : "Send deposit request"}</Button>
    </form>
  );
}

function RequestSettings({ businessId, onDone }: { businessId: string; onDone: () => void }) {
  const { data } = useApi<Settings>(`/businesses/${businessId}/design-requests/settings`);
  const [v, setV] = useState<{ intro: string; deposit: string; min_age: string }>();
  const [error, setError] = useState<string>();
  if (!data) return <Loading />;
  const cur = v ?? { intro: data.intro, deposit: toDollars(data.deposit_cents), min_age: data.min_age?.toString() ?? "" };

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(cur.deposit || "0");
    if (cents === null) return setError("Check the deposit");
    try {
      await api(`/businesses/${businessId}/design-requests/settings`, { method: "PUT", body: JSON.stringify({ intro: cur.intro, deposit_cents: cents, min_age: cur.min_age ? Number(cur.min_age) : null }) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <Card title="Request form settings">
      <form onSubmit={save} className="space-y-4">
        <label className="block text-sm font-medium text-slate-700">Intro on the form
          <textarea rows={2} maxLength={1000} value={cur.intro} onChange={(e) => setV({ ...cur, intro: e.target.value })} className={`mt-1 ${inputClass}`} />
        </label>
        <div className="flex flex-wrap gap-4">
          <label className="text-sm font-medium text-slate-700">Usual deposit ($)<input inputMode="decimal" value={cur.deposit} onChange={(e) => setV({ ...cur, deposit: e.target.value })} className={`mt-1 w-32 ${inputClass}`} /></label>
          <label className="text-sm font-medium text-slate-700">Minimum age<input type="number" min={0} max={99} value={cur.min_age} onChange={(e) => setV({ ...cur, min_age: e.target.value })} placeholder="None" className={`mt-1 w-32 ${inputClass}`} /></label>
        </div>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex gap-2"><Button type="submit">Save</Button><Button type="button" variant="secondary" onClick={onDone}>Cancel</Button></div>
      </form>
    </Card>
  );
}
