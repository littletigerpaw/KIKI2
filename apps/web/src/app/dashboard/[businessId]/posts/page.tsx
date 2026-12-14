"use client";

import { useEffect, useRef, useState } from "react";
import { useBusiness } from "@/components/business-context";
import { PostBody } from "@/components/posts/post-body";
import { Loading } from "@/components/ui";
import { aiStatus, describeImage, writeExcerpt, writePost } from "@/lib/ai";
import { api, uploadPhoto } from "@/lib/api";
import { ask, confirmAction } from "@/lib/dialog";
import { useApi } from "@/lib/use-api";

interface Post {
  id: string; title: string; slug: string; excerpt: string; body: string; cover_image: string | null; cover_alt: string;
  status: "draft" | "published"; published_at: string | null; pinned: boolean; author: string; created_at: string; updated_at: string;
}
type Draft = Omit<Post, "id" | "created_at" | "updated_at"> & { id?: string };

const EMPTY: Draft = { title: "", slug: "", excerpt: "", body: "", cover_image: null, cover_alt: "", status: "draft", published_at: null, pinned: false, author: "" };

const scheduled = (p: { status: string; published_at: string | null }) => p.status === "published" && !!p.published_at && new Date(p.published_at) > new Date();
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
// <input type="datetime-local"> works in local time without a zone
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** News & blog: posts shown on the business's site at /news and in KIKI Studio's "Latest news" block. */
export default function PostsPage() {
  const { business } = useBusiness();
  const { data, reload } = useApi<Post[]>(`/businesses/${business.id}/posts`);
  const [editing, setEditing] = useState<Draft | null>(null);

  if (editing) return <Editor initial={editing} businessId={business.id} storePath={`/sites/${business.slug}`} onDone={() => { setEditing(null); reload(); }} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">News & blog</h1>
          <p className="text-sm text-slate-500">Share updates, stories and announcements. They appear on your site at /news, and anywhere you add a Latest news block in KIKI Studio.</p>
        </div>
        <button onClick={() => setEditing(EMPTY)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500">+ New post</button>
      </div>
      {!data ? <Loading /> : data.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-slate-200 px-6 py-16 text-center">
          <p className="text-4xl" aria-hidden>📰</p>
          <p className="mt-2 font-semibold text-slate-900">No posts yet</p>
          <p className="mt-1 text-sm text-slate-500">Write your first one: a new product, an event coming up, holiday hours, a story about your team.</p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          {data.map((p) => (
            <li key={p.id}>
              <button onClick={() => setEditing(p)} className="flex w-full items-center gap-4 p-4 text-left hover:bg-slate-50">
                {p.cover_image
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={p.cover_image} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
                  : <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-2xl" aria-hidden>📰</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{p.pinned && "📌 "}{p.title}</span>
                  <span className="block truncate text-sm text-slate-500">{p.excerpt || p.body.slice(0, 120) || "No text yet"}</span>
                </span>
                <span className="shrink-0 text-right text-xs">
                  <Status post={p} />
                  <span className="mt-1 block text-slate-400">{p.published_at ? shortDate(p.published_at) : `Edited ${shortDate(p.updated_at)}`}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Status({ post }: { post: { status: string; published_at: string | null } }) {
  const [label, cls] = post.status === "draft" ? ["Draft", "bg-slate-100 text-slate-600"] : scheduled(post) ? ["Scheduled", "bg-amber-100 text-amber-800"] : ["Published", "bg-emerald-100 text-emerald-800"];
  return <span className={`inline-block rounded-full px-2 py-0.5 font-semibold ${cls}`}>{label}</span>;
}

const MARKS: { label: string; title: string; wrap?: [string, string]; line?: string }[] = [
  { label: "H", title: "Heading", line: "## " },
  { label: "B", title: "Bold", wrap: ["**", "**"] },
  { label: "I", title: "Italic", wrap: ["*", "*"] },
  { label: "•", title: "Bullet list", line: "- " },
  { label: "1.", title: "Numbered list", line: "1. " },
  { label: "❝", title: "Quote", line: "> " },
  { label: "🔗", title: "Link", wrap: ["[", "](https://)"] },
];

function Editor({ initial, businessId, storePath, onDone }: { initial: Draft; businessId: string; storePath: string; onDone: () => void }) {
  const [post, setPost] = useState<Draft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const body = useRef<HTMLTextAreaElement>(null);
  const set = (patch: Partial<Draft>) => setPost((p) => ({ ...p, ...patch }));
  const [aiOn, setAiOn] = useState(false);
  const [aiBusy, setAiBusy] = useState<"post" | "excerpt" | "alt">();
  useEffect(() => {
    aiStatus(businessId).then((s) => setAiOn(s.available), () => setAiOn(false));
  }, [businessId]);

  async function withAi(kind: "post" | "excerpt" | "alt", run: () => Promise<void>) {
    setAiBusy(kind);
    setError(undefined);
    try {
      await run();
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI writing help isn't available right now");
    } finally {
      setAiBusy(undefined);
    }
  }
  async function draftWithAi() {
    const topic = await ask("What should the post be about? Add any facts to include (dates, prices, names).", { placeholder: "e.g. Our new fall menu starts Oct 1: pumpkin bread, chai lattes", okLabel: "Write it" });
    if (!topic?.trim()) return;
    if ((post.title || post.body) && !(await confirmAction("Replace the title, summary and text you have with the AI's draft?", { okLabel: "Replace" }))) return;
    await withAi("post", async () => {
      const draft = await writePost(businessId, topic);
      set({ title: draft.title.slice(0, 140), excerpt: draft.excerpt.slice(0, 300), body: draft.body });
    });
  }
  const aiBtn = "rounded-lg bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 ring-1 ring-violet-200 hover:bg-violet-100 disabled:opacity-50";

  function mark(m: (typeof MARKS)[number]) {
    const el = body.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    let next: string, caret: number;
    if (m.wrap) {
      const chosen = value.slice(a, b) || m.title.toLowerCase();
      next = value.slice(0, a) + m.wrap[0] + chosen + m.wrap[1] + value.slice(b);
      caret = a + m.wrap[0].length + chosen.length;
    } else {
      const start = value.lastIndexOf("\n", a - 1) + 1;
      next = value.slice(0, start) + m.line + value.slice(start);
      caret = b + m.line!.length;
    }
    set({ body: next });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(caret, caret); });
  }

  async function save(status: Draft["status"]) {
    if (!post.title.trim()) return setError("Give your post a title");
    setSaving(true);
    setError(undefined);
    try {
      const payload = { ...post, status, id: undefined };
      if (post.id) await api(`/businesses/${businessId}/posts/${post.id}`, { method: "PUT", body: JSON.stringify(payload) });
      else await api(`/businesses/${businessId}/posts`, { method: "POST", body: JSON.stringify(payload) });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the post");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!post.id || !(await confirmAction(`Delete "${post.title}"? This can't be undone.`, { okLabel: "Delete", danger: true }))) return;
    await api(`/businesses/${businessId}/posts/${post.id}`, { method: "DELETE" });
    onDone();
  }

  async function cover(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(undefined);
    try {
      set({ cover_image: await uploadPhoto(businessId, file) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that photo");
    } finally {
      setUploading(false);
    }
  }

  const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none";
  const live = post.id && initial.status === "published" && !scheduled(initial);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button onClick={onDone} className="text-sm text-slate-500 hover:text-slate-800">← All posts</button>
        <div className="flex items-center gap-3 text-sm">
          {post.id && <Status post={initial} />}
          {live && <a href={`${storePath}/news/${initial.slug}`} target="_blank" rel="noreferrer" className="font-semibold text-indigo-600 hover:underline">View on your site ↗</a>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-4 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          {aiOn && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-violet-50/60 px-3 py-2 text-sm text-violet-900">
              <span>✨ Not sure what to write? Give the AI a topic and it drafts the post for you to edit.</span>
              <button type="button" disabled={!!aiBusy} onClick={() => void draftWithAi()} className={aiBtn}>{aiBusy === "post" ? "Writing…" : "Write a draft for me"}</button>
            </div>
          )}
          <input value={post.title} onChange={(e) => set({ title: e.target.value })} maxLength={140} placeholder="Post title"
            aria-label="Title" className="w-full border-0 border-b border-slate-200 pb-2 text-2xl font-bold text-slate-900 focus:border-indigo-500 focus:ring-0 focus:outline-none" />
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Short summary</span>
            <span className="text-slate-400"> (shown in lists and on Google)</span>
            {aiOn && post.body.trim() && (
              <button type="button" disabled={!!aiBusy} className={`ml-2 ${aiBtn}`}
                onClick={() => void withAi("excerpt", async () => { const [first] = await writeExcerpt(businessId, `${post.title}\n\n${post.body}`); if (first) set({ excerpt: first.slice(0, 300) }); })}>
                {aiBusy === "excerpt" ? "Writing…" : "✨ Write it"}
              </button>
            )}
            <textarea value={post.excerpt} onChange={(e) => set({ excerpt: e.target.value })} maxLength={300} rows={2} className={`mt-1 ${input}`} />
          </label>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Formatting">
                {MARKS.map((m) => (
                  <button key={m.title} type="button" title={m.title} aria-label={m.title} disabled={preview} onClick={() => mark(m)}
                    className="min-w-9 rounded-md px-2 py-1.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40">{m.label}</button>
                ))}
              </div>
              <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                <button type="button" onClick={() => setPreview(false)} className={`rounded-md px-3 py-1 ${!preview ? "bg-white shadow-sm" : "text-slate-600"}`}>Write</button>
                <button type="button" onClick={() => setPreview(true)} className={`rounded-md px-3 py-1 ${preview ? "bg-white shadow-sm" : "text-slate-600"}`}>Preview</button>
              </div>
            </div>
            {preview ? (
              <div className="mt-2 min-h-80 rounded-lg p-4 ring-1 ring-slate-200">{post.body.trim() ? <PostBody body={post.body} base={storePath} /> : <p className="text-sm text-slate-400">Nothing written yet.</p>}</div>
            ) : (
              <textarea ref={body} value={post.body} onChange={(e) => set({ body: e.target.value })} rows={16} maxLength={50_000} aria-label="Post text"
                placeholder={"Write your post here.\n\nLeave an empty line between paragraphs. Use the buttons above for headings, bold, lists and links."}
                className={`mt-2 font-mono leading-relaxed ${input}`} />
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="space-y-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 text-sm">
            <p className="font-semibold text-slate-900">Cover photo</p>
            {post.cover_image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={post.cover_image} alt="" className="aspect-[16/9] w-full rounded-lg object-cover" />
            )}
            <div className="flex gap-2">
              <label className={`cursor-pointer rounded-lg px-3 py-1.5 font-semibold ring-1 ring-slate-300 hover:bg-slate-50 ${uploading ? "opacity-50" : ""}`}>
                {uploading ? "Uploading…" : post.cover_image ? "Replace" : "Upload photo"}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden disabled={uploading}
                  onChange={(e) => { void cover(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {post.cover_image && <button type="button" onClick={() => set({ cover_image: null, cover_alt: "" })} className="text-slate-500 hover:text-rose-600">Remove</button>}
            </div>
            {post.cover_image && (
              <label className="block">
                <span className="text-slate-600">What the photo shows (for screen readers and Google)</span>
                <input value={post.cover_alt} onChange={(e) => set({ cover_alt: e.target.value })} maxLength={250} className={`mt-1 ${input}`} />
              </label>
            )}
            {post.cover_image && aiOn && (
              <button type="button" disabled={!!aiBusy} className={aiBtn}
                onClick={() => void withAi("alt", async () => set({ cover_alt: (await describeImage(businessId, post.cover_image!)).slice(0, 250) }))}>
                {aiBusy === "alt" ? "Looking at the photo…" : "✨ Describe the photo for me"}
              </button>
            )}
          </div>
          <div className="space-y-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 text-sm">
            <label className="block">
              <span className="text-slate-600">Written by (optional)</span>
              <input value={post.author} onChange={(e) => set({ author: e.target.value })} maxLength={80} className={`mt-1 ${input}`} />
            </label>
            <label className="block">
              <span className="text-slate-600">Publish date</span>
              <input type="datetime-local" value={toLocalInput(post.published_at)} className={`mt-1 ${input}`}
                onChange={(e) => set({ published_at: e.target.value ? new Date(e.target.value).toISOString() : null })} />
              <span className="mt-1 block text-xs text-slate-400">Blank = when you publish. A future date schedules it.</span>
            </label>
            <label className="block">
              <span className="text-slate-600">Address</span>
              <span className="mt-1 flex items-center rounded-lg border border-slate-300 text-slate-400 focus-within:border-indigo-500">
                <span className="pl-3">/news/</span>
                <input value={post.slug} onChange={(e) => set({ slug: e.target.value })} maxLength={80} placeholder="made from the title"
                  className="w-full min-w-0 border-0 bg-transparent py-2 pr-3 text-slate-900 focus:ring-0 focus:outline-none" />
              </span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={post.pinned} onChange={(e) => set({ pinned: e.target.checked })} />
              <span>📌 Pin to the top</span>
            </label>
          </div>
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <div className="grid gap-2">
            <button disabled={saving} onClick={() => void save("published")} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
              {saving ? "Saving…" : post.published_at && new Date(post.published_at) > new Date() ? "Schedule" : initial.status === "published" ? "Update post" : "Publish"}
            </button>
            <button disabled={saving} onClick={() => void save("draft")} className="rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50">
              {initial.status === "published" && post.id ? "Unpublish (back to draft)" : "Save draft"}
            </button>
            {post.id && <button onClick={() => void remove()} className="pt-1 text-sm text-rose-600 hover:underline">Delete post</button>}
          </div>
        </aside>
      </div>
    </div>
  );
}
