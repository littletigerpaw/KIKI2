"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { shopApi } from "@/lib/shop-api";
import { useApi } from "@/lib/use-api";

interface Photo { url: string; caption: string }
export interface Gallery {
  id: string; title: string; client_name: string; email: string; booking_id: string | null; photos: Photo[]; picks: string[];
  max_picks: number | null; allow_download: boolean; message: string; expires_on: string | null; status: "draft" | "sent";
  sent_at: string | null; picks_sent_at: string | null; created_at: string; link: string;
}
const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

// ---------- The team ----------

/** All galleries, newest first; open one to upload, send and see the client's picks. */
export function GalleriesManager({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data, reload, setData } = useApi<Gallery[]>(`/businesses/${businessId}/galleries`);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  if (!data) return <Loading />;
  const open = data.find((g) => g.id === openId);
  const replace = (g: Gallery) => setData(data.map((x) => (x.id === g.id ? g : x)));

  if (open) {
    return <GalleryEditor businessId={businessId} gallery={open} manager={manager} onChange={replace}
      onBack={() => setOpenId(null)} onDeleted={() => { setOpenId(null); reload(); }} />;
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Client galleries</h1>
          <p className="text-sm text-slate-500">Upload a shoot and send your client a private link. They heart their favourites and send them back.</p>
        </div>
        {!adding && <Button onClick={() => setAdding(true)}>+ New gallery</Button>}
      </div>
      {adding && <GallerySettings businessId={businessId} onCancel={() => setAdding(false)} onSaved={(g) => { setAdding(false); setData([g, ...data]); setOpenId(g.id); }} />}
      {data.length === 0 && !adding ? (
        <p className="rounded-xl border-2 border-dashed border-slate-200 px-6 py-16 text-center text-sm text-slate-500">No galleries yet. Make one after your next shoot.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((g) => (
            <button key={g.id} onClick={() => setOpenId(g.id)} className="overflow-hidden rounded-xl bg-white text-left shadow-sm ring-1 ring-slate-200 hover:ring-indigo-300">
              <div className="aspect-[3/2] bg-slate-100">
                {g.photos[0] && <img src={g.photos[0].url} alt="" className="size-full object-cover" />}
              </div>
              <div className="p-4">
                <p className="truncate font-semibold text-slate-900">{g.title}</p>
                <p className="truncate text-sm text-slate-500">{g.client_name} · {g.photos.length} photos</p>
                <p className="mt-2 text-xs">
                  {g.status === "draft" ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">Draft</span>
                    : g.picks_sent_at ? <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">♥ {g.picks.length} picks in</span>
                    : <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700">Sent {day(g.sent_at!)}{g.picks.length ? ` · ${g.picks.length} hearted so far` : ""}</span>}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function GallerySettings({ businessId, gallery, onSaved, onCancel }: { businessId: string; gallery?: Gallery; onSaved: (g: Gallery) => void; onCancel: () => void }) {
  const [v, setV] = useState({
    title: gallery?.title ?? "", client_name: gallery?.client_name ?? "", email: gallery?.email ?? "", max_picks: gallery?.max_picks?.toString() ?? "",
    allow_download: gallery?.allow_download ?? false, message: gallery?.message ?? "", expires_on: gallery?.expires_on ?? "",
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV({ ...v, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const body = JSON.stringify({ ...v, max_picks: v.max_picks ? Number(v.max_picks) : null, expires_on: v.expires_on || null });
      onSaved(await api<Gallery>(`/businesses/${businessId}/galleries${gallery ? `/${gallery.id}` : ""}`, { method: gallery ? "PUT" : "POST", body }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const label = "text-sm font-medium text-slate-700";
  return (
    <Card title={gallery ? "Gallery settings" : "New gallery"}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <label className={`${label} sm:col-span-2`}>Title<input required maxLength={160} value={v.title} onChange={set("title")} placeholder="The Garcia family, fall portraits" className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>Client&apos;s name<input required maxLength={120} value={v.client_name} onChange={set("client_name")} className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>Client&apos;s email<input required type="email" value={v.email} onChange={set("email")} className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>How many can they choose? <span className="font-normal text-slate-500">(blank = any)</span>
          <input type="number" min={1} max={500} value={v.max_picks} onChange={set("max_picks")} placeholder="e.g. 30 to edit" className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>Link expires <span className="font-normal text-slate-500">(optional)</span><input type="date" value={v.expires_on} onChange={set("expires_on")} className={`mt-1 ${inputClass}`} /></label>
        <label className={`${label} sm:col-span-2`}>Message to your client <span className="font-normal text-slate-500">(optional)</span>
          <textarea rows={2} maxLength={2000} value={v.message} onChange={set("message")} className={`mt-1 ${inputClass}`} />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2"><input type="checkbox" checked={v.allow_download} onChange={set("allow_download")} /> Let them download the photos</label>
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : gallery ? "Save" : "Create gallery"}</Button>
          <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        </div>
        <div className="sm:col-span-2"><ErrorNote>{error}</ErrorNote></div>
      </form>
    </Card>
  );
}

function GalleryEditor({ businessId, gallery: g, manager, onChange, onBack, onDeleted }: {
  businessId: string; gallery: Gallery; manager: boolean; onChange: (g: Gallery) => void; onBack: () => void; onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [onlyPicks, setOnlyPicks] = useState(false);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const path = `/businesses/${businessId}/galleries/${g.id}`;

  async function savePhotos(photos: Photo[]) {
    onChange(await api<Gallery>(`${path}/photos`, { method: "PUT", body: JSON.stringify(photos) }));
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError(undefined);
    const added: Photo[] = [];
    const list = Array.from(files);
    try {
      for (const [i, f] of list.entries()) {
        setUploading(`Uploading ${i + 1} of ${list.length}…`);
        added.push({ url: await uploadPhoto(businessId, f), caption: "" });
      }
    } catch (err) {
      setError(`${(err as Error).message} (${added.length} uploaded)`);
    }
    try {
      if (added.length) await savePhotos([...g.photos, ...added]);
    } catch (err) {
      setError((err as Error).message);
    }
    setUploading(null);
  }

  async function removePhoto(url: string) {
    if (g.picks.includes(url) && !(await confirmAction("Your client hearted this one. Remove it anyway?"))) return;
    await savePhotos(g.photos.filter((p) => p.url !== url)).catch((err) => setError((err as Error).message));
  }

  async function send() {
    if (g.status === "sent" && !(await confirmAction(`Email ${g.client_name} the link again?`))) return;
    try {
      onChange(await api<Gallery>(`${path}/send`, { method: "POST" }));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove() {
    if (!(await confirmAction(`Delete “${g.title}”? Your client's link stops working. The photos can't be recovered from here.`))) return;
    await api(path, { method: "DELETE" });
    onDeleted();
  }

  const shown = onlyPicks ? g.photos.filter((p) => g.picks.includes(p.url)) : g.photos;
  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm font-medium text-indigo-600">← All galleries</button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-slate-900">{g.title}</h1>
          <p className="text-sm text-slate-500">
            {g.client_name} ({g.email}) · {g.photos.length} photos{g.max_picks ? ` · they choose up to ${g.max_picks}` : ""}{g.allow_download ? " · downloads on" : ""}
            {g.expires_on ? ` · expires ${day(g.expires_on)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setEditing(!editing)}>Settings</Button>
          {g.status === "sent" && (
            <Button variant="secondary" onClick={() => navigator.clipboard.writeText(g.link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
              {copied ? "Copied ✓" : "Copy link"}
            </Button>
          )}
          <Button onClick={send} disabled={!g.photos.length}>{g.status === "sent" ? "Resend" : `Send to ${g.client_name.split(" ")[0]}`}</Button>
        </div>
      </div>
      {editing && <GallerySettings businessId={businessId} gallery={g} onCancel={() => setEditing(false)} onSaved={(x) => { onChange(x); setEditing(false); }} />}
      {g.status === "sent" && (
        <p className={`rounded-lg px-4 py-3 text-sm ${g.picks_sent_at ? "bg-emerald-50 text-emerald-900" : "bg-indigo-50 text-indigo-900"}`}>
          {g.picks_sent_at ? `♥ ${g.client_name} sent ${g.picks.length} favourites on ${day(g.picks_sent_at)}.`
            : `Sent ${day(g.sent_at!)}. ${g.picks.length ? `${g.picks.length} hearted so far; they haven't sent them yet.` : "No favourites yet."}`}
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 ${uploading ? "pointer-events-none opacity-60" : ""}`}>
          {uploading ?? "Upload photos"}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
        </label>
        {g.picks.length > 0 && (
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={onlyPicks} onChange={(e) => setOnlyPicks(e.target.checked)} /> Only their favourites ({g.picks.length})</label>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-slate-200 px-6 py-16 text-center text-sm text-slate-500">Upload the photos from the shoot. You can pick several at once.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((p) => (
            <div key={p.url} className={`group relative overflow-hidden rounded-lg bg-slate-100 ${g.picks.includes(p.url) ? "ring-2 ring-rose-400" : ""}`}>
              <img src={p.url} alt={p.caption} className="aspect-square w-full object-cover" />
              {g.picks.includes(p.url) && <span className="absolute left-2 top-2 rounded-full bg-white/90 px-1.5 text-sm text-rose-500" title="Their favourite">♥</span>}
              <button onClick={() => removePhoto(p.url)} className="absolute right-2 top-2 hidden rounded bg-white/90 px-2 py-0.5 text-xs font-medium text-slate-700 hover:text-red-600 group-hover:block">Remove</button>
            </div>
          ))}
        </div>
      )}
      {manager && <button onClick={remove} className="text-sm text-slate-400 hover:text-red-600">Delete this gallery</button>}
    </div>
  );
}

// ---------- The client ----------

interface ClientView {
  business_name: string; title: string; client_name: string; message: string; photos: Photo[]; picks: string[];
  max_picks: number | null; allow_download: boolean; expires_on: string | null; picks_sent_at: string | null;
}

/** The client's private gallery: heart favourites (saved as they go), view large, download if allowed, send picks. */
export function ClientGallery({ host, token }: { host: string; token: string }) {
  const [g, setG] = useState<ClientView | null>();
  const [problem, setProblem] = useState<string>();
  const [error, setError] = useState<string>();
  const [big, setBig] = useState<number | null>(null);
  const [onlyPicks, setOnlyPicks] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    shopApi<ClientView>(host, `/galleries/${token}`).then(setG, (err: Error) => { setProblem(err.message); setG(null); });
  }, [host, token]);

  // Arrow keys and Escape in the large view.
  useEffect(() => {
    if (big === null || !g) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBig(null);
      if (e.key === "ArrowRight") setBig((i) => (i === null ? i : Math.min(i + 1, shown.length - 1)));
      if (e.key === "ArrowLeft") setBig((i) => (i === null ? i : Math.max(i - 1, 0)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (g === undefined) return <Loading />;
  if (!g) return <p className="mx-auto max-w-xl px-6 py-24 text-center text-slate-600">{problem}</p>;
  const shown = onlyPicks ? g.photos.filter((p) => g.picks.includes(p.url)) : g.photos;
  const full = g.max_picks !== null && g.picks.length >= g.max_picks;

  async function toggle(url: string) {
    if (!g) return;
    const picks = g.picks.includes(url) ? g.picks.filter((u) => u !== url) : [...g.picks, url];
    setError(undefined);
    setG({ ...g, picks }); // feels instant; the server has the last word
    try {
      setG(await shopApi<ClientView>(host, `/galleries/${token}/picks`, { method: "PUT", body: JSON.stringify({ picks }) }));
    } catch (err) {
      setError((err as Error).message);
      setG(g);
    }
  }

  async function sendPicks() {
    setBusy(true);
    setError(undefined);
    try {
      setG(await shopApi<ClientView>(host, `/galleries/${token}/picks/send`, { method: "POST" }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const heart = (url: string, large = false) => {
    const on = g.picks.includes(url);
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); toggle(url); }} disabled={!on && full}
        aria-label={on ? "Remove from favourites" : "Add to favourites"} aria-pressed={on}
        className={`rounded-full bg-white/90 shadow ${large ? "px-4 py-2 text-base" : "size-9 text-lg"} ${on ? "text-rose-500" : "text-slate-400 hover:text-rose-400"} disabled:opacity-40`}>
        {on ? "♥" : "♡"}{large && (on ? " Favourite" : " Add to favourites")}
      </button>
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <p className="text-sm font-medium text-slate-500">{g.business_name}</p>
      <h1 className="mt-1 text-3xl font-bold text-slate-900">{g.title}</h1>
      {g.message && <p className="mt-3 max-w-2xl whitespace-pre-line text-slate-600">{g.message}</p>}
      <div className="sticky top-0 z-10 -mx-4 mt-6 flex flex-wrap items-center justify-between gap-3 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <p className="text-sm text-slate-700">
          <span className="font-semibold text-rose-500">♥ {g.picks.length}</span>
          {g.max_picks ? ` of ${g.max_picks} chosen` : " favourites"} · {g.photos.length} photos
          {g.expires_on && <span className="text-slate-500"> · available until {day(g.expires_on)}</span>}
        </p>
        <div className="flex items-center gap-3">
          {g.picks.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={onlyPicks} onChange={(e) => setOnlyPicks(e.target.checked)} /> Only favourites</label>
          )}
          <button onClick={sendPicks} disabled={busy || !g.picks.length} className="rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {g.picks_sent_at ? "Send updated favourites" : "Send my favourites"}
          </button>
        </div>
      </div>
      {g.picks_sent_at && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">✓ Sent to {g.business_name}. You can still change them and send again.</p>}
      {full && !g.picks_sent_at && <p className="mt-2 text-sm text-slate-600">You&apos;ve chosen {g.max_picks}. Un-heart one to swap it.</p>}
      <ErrorNote>{error}</ErrorNote>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((p, i) => (
          <div key={p.url} onClick={() => setBig(i)} className="relative cursor-zoom-in overflow-hidden rounded-md bg-slate-100">
            <img src={p.url} alt={p.caption} loading="lazy" className="aspect-square w-full object-cover" />
            <span className="absolute bottom-2 right-2">{heart(p.url)}</span>
          </div>
        ))}
      </div>
      {big !== null && shown[big] && (
        <div role="dialog" aria-label="Photo" className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4" onClick={() => setBig(null)}>
          <div className="flex justify-between text-sm text-white/80">
            <span>{big + 1} / {shown.length}</span>
            <button onClick={() => setBig(null)} className="font-semibold text-white">Close ✕</button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setBig(Math.max(big - 1, 0))} disabled={big === 0} aria-label="Previous" className="px-3 text-3xl text-white disabled:opacity-20">‹</button>
            <img src={shown[big].url} alt={shown[big].caption} className="max-h-full min-w-0 max-w-full object-contain" />
            <button onClick={() => setBig(Math.min(big + 1, shown.length - 1))} disabled={big === shown.length - 1} aria-label="Next" className="px-3 text-3xl text-white disabled:opacity-20">›</button>
          </div>
          <div className="flex justify-center gap-3 pt-3" onClick={(e) => e.stopPropagation()}>
            {heart(shown[big].url, true)}
            {g.allow_download && <a href={shown[big].url} download target="_blank" rel="noreferrer" className="rounded-full bg-white/90 px-4 py-2 text-base text-slate-800">↓ Download</a>}
          </div>
        </div>
      )}
    </div>
  );
}

interface MyGallery { title: string; token: string; photos: number; cover: string | null; expires_on: string | null }

/** In the customer's store account. */
export function MyGalleries({ host, email, base }: { host: string; email: string; base: string }) {
  const [list, setList] = useState<MyGallery[]>();
  useEffect(() => {
    shopApi<MyGallery[]>(host, "/galleries", { customer: email }).then(setList, () => setList([]));
  }, [host, email]);
  if (!list) return <Loading />;
  if (!list.length) return <p className="mt-6 rounded-xl bg-slate-50 px-5 py-6 text-center text-sm text-slate-500">When your photos are ready, they&apos;ll be here.</p>;
  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2">
      {list.map((g) => (
        <Link key={g.token} href={`${base}/gallery/${g.token}`} className="overflow-hidden rounded-xl ring-1 ring-slate-200 hover:ring-[var(--store)]">
          <div className="aspect-[3/2] bg-slate-100">{g.cover && <img src={g.cover} alt="" className="size-full object-cover" />}</div>
          <div className="p-3">
            <p className="font-semibold text-slate-900">{g.title}</p>
            <p className="text-xs text-slate-500">{g.photos} photos{g.expires_on ? ` · until ${day(g.expires_on)}` : ""}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
