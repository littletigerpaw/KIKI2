"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KikiStudioEditor, templates as generalTemplates, type PluginDefinition, type SavedSection, type VersionHost, type MediaHost, type PageLockHost, type CommentHost, type StudioComment, type GuideHost } from "@kiki-studio/editor";
import { checkDocument, parseDocument, type DesignDocument } from "@kiki-studio/schema";
import { BlockPreview } from "@/components/studio/block-preview";
import { Loading } from "@/components/ui";
import { aiHelp, aiStatus, describeImage } from "@/lib/ai";
import { liveHost } from "@/lib/live";
import { api, streamText, uploadAudio, uploadPhoto, uploadVideo } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { siteUrl } from "@/lib/industries";
import { KIKI_BLOCKS } from "@/lib/kiki-blocks";
import { industryTemplates, kikiGeneralTemplates, templateCategory } from "@/lib/studio-templates";
import { useEmail } from "@/lib/session";
import type { Billing, BusinessDetail, Site } from "@/lib/types";

type SaveState = "saved" | "unsaved" | "saving" | "error";

/** Store pages KIKI serves itself, so the site check doesn't call links to them broken. */
const KIKI_PATHS = ["/products", "/menu", "/reserve", "/schedule", "/book", "/events", "/tours", "/rentals", "/listings", "/memberships", "/packs",
  "/gift-cards", "/reviews", "/team", "/account", "/app", "/cart", "/design-request", "/private-events", "/checkout", "/staff", "/news"];

/** KIKI's live blocks for this business (only for the tools it uses), as Studio plugins. */
function livePlugins(business: BusinessDetail, host: string | undefined): PluginDefinition[] {
  const on = (m: string) => business.modules.some((x) => x.module === m && x.enabled);
  return KIKI_BLOCKS.filter((b) => !b.modules.length || b.modules.some(on)).map((b) => ({
    kind: b.kind,
    label: b.label,
    icon: b.icon,
    description: `${b.description} Always shows your latest; nothing to update by hand.`,
    defaults: { title: b.title ?? "", ...(b.count ? { count: b.count } : {}), link: true, ...(b.kind === "contact" ? { hours: true } : {}), ...(b.kind === "newsletter" ? { text: "", button: "Sign up", askName: false } : {}) },
    fields: b.kind === "actions" ? [] : [
      { key: "title", label: "Heading (blank = the usual one)", type: "text" as const },
      ...(b.count ? [{ key: "count", label: "How many to show", type: "number" as const, min: 1, max: 24 }] : []),
      ...(b.kind === "partners" ? [{ key: "area", label: "Only tours in (an island or area, e.g. Maui; blank = all)", type: "text" as const }] : []),
      ...(b.kind === "newsletter" ? [
        { key: "text", label: "The line under it (blank = New arrivals, events and deals…)", type: "text" as const },
        { key: "button", label: "Button words", type: "text" as const },
        { key: "askName", label: "Ask for their name too", type: "toggle" as const },
      ] : []),
      ...(b.kind === "contact" ? [{ key: "hours", label: "Show the opening hours too", type: "toggle" as const }] : []),
      ...(b.kind !== "plans" && b.kind !== "gift" && b.kind !== "hours" && b.kind !== "contact" && b.kind !== "newsletter" ? [{ key: "link", label: "Show the “See all” link", type: "toggle" as const }] : []),
    ],
    render: (node) => <BlockPreview node={node} host={host} />,
  }));
}
const SAVE_AFTER_MS = 1200;

/** KIKI Studio: design the business's site in the full-screen editor. Autosaves the draft; Publish makes it live. */
export function StudioApp({ businessId }: { businessId: string }) {
  const router = useRouter();
  const email = useEmail();
  useEffect(() => {
    if (email === null) router.replace("/login");
  }, [email, router]);
  if (!email) return <Loading />;
  return <Loaded businessId={businessId} />;
}

interface Loaded { business: BusinessDetail; site: Site | null; billing: Billing | null; doc: DesignDocument | null; saved: SavedSection[] }

function Loaded({ businessId }: { businessId: string }) {
  const [data, setData] = useState<Loaded>();
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    Promise.all([
      api<BusinessDetail>(`/businesses/${businessId}`),
      api<Site[]>(`/businesses/${businessId}/sites`),
      api<Billing>(`/businesses/${businessId}/billing`).catch(() => null),
      api<SavedSection[]>(`/businesses/${businessId}/saved-sections`).catch(() => []),
    ]).then(([business, sites, billing, saved]) => {
      const site = sites[0] ?? null;
      const parsed = site ? parseDocument(site.design) : null;
      setData({ business, site, billing, doc: parsed?.success ? parsed.data : null, saved });
    }, (err: Error) => setProblem(err.message));
  }, [businessId]);

  if (problem) return <Message title="Can't open KIKI Studio" body={problem} businessId={businessId} />;
  if (!data) return <Loading label="Opening KIKI Studio…" />;
  const { business, site, billing, doc, saved } = data;
  if (business.role === "staff") return <Message title="Ask an owner or manager" body="Only owners and managers can design the site." businessId={businessId} />;
  if (billing?.studio_live && !billing.studio_access) {
    return <Message title="Get KIKI Studio" businessId={businessId}
      body="Design every page of your site yourself, with a one-time purchase. Or have KIKI design it for you."
      action={{ href: `/dashboard/${businessId}/billing`, label: "See the options" }} />;
  }
  if (!site) return <Message title="No site yet" body="This business doesn't have a site to design yet." businessId={businessId} />;
  return <Editor business={business} site={site} doc={doc} saved={saved} />;
}

interface Version { id: string; published_by: string | null; created_at: string; pages: number; live: boolean; kind: "publish" | "checkpoint"; label: string | null }

function Editor({ business, site, doc: startDoc, saved }: { business: BusinessDetail; site: Site; doc: DesignDocument | null; saved: SavedSection[] }) {
  // The design in the editor, and a key that starts the editor afresh when an earlier version is brought back
  const [doc, setDoc] = useState(startDoc);
  const [editorKey, setEditorKey] = useState(0);
  const path = `/businesses/${business.id}/sites/${site.id}`;
  const [state, setState] = useState<SaveState>("saved");
  const [live, setLive] = useState({ changes: site.has_changes ?? !site.published_at, publishedAt: site.published_at });
  const [error, setError] = useState<string>();
  const [publishing, setPublishing] = useState(false);
  const latest = useRef<DesignDocument | null>(null);
  const latestDoc = useRef<DesignDocument | null>(startDoc); // what's in the editor now (for the site check)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const primary = business.domains.find((d) => d.is_primary);
  const [plugins] = useState(() => livePlugins(business, primary?.hostname));
  // Every industry's designs (their own industry's open first), then Studio's general ones
  const [templates] = useState(() => [...industryTemplates(business.name), ...kikiGeneralTemplates(generalTemplates)]);

  const save = useCallback(async () => {
    const d = latest.current;
    if (!d) return true;
    latest.current = null;
    setState("saving");
    try {
      const out = await api<Site>(`${path}/design`, { method: "PUT", body: JSON.stringify({ design: d }) });
      setLive((l) => ({ ...l, changes: out.has_changes ?? true }));
      setState(latest.current ? "unsaved" : "saved");
      setError(undefined);
      return true;
    } catch (err) {
      latest.current = latest.current ?? d; // try again with the next change, or on publish
      setState("error");
      setError((err as Error).message);
      return false;
    }
  }, [path]);

  const onChange = useCallback((d: DesignDocument) => {
    latest.current = d;
    latestDoc.current = d;
    setState("unsaved");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_AFTER_MS);
  }, [save]);

  // AI writing help shows only when it works for this business (Growth and up, once KIKI switches it on)
  const [aiOn, setAiOn] = useState(false);
  useEffect(() => {
    aiStatus(business.id).then((s) => setAiOn(s.available), () => setAiOn(false));
  }, [business.id]);

  // Don't lose work: save on the way out, and warn if a save is still pending.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (latest.current) {
        save();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
    };
  }, [save]);

  async function publish() {
    clearTimeout(timer.current);
    if (!(await save())) return;
    // The site check first: anything that must be fixed is worth a second thought
    const current = latestDoc.current;
    const errors = current ? checkDocument(current, { knownPaths: KIKI_PATHS }).filter((i) => i.severity === "error") : [];
    const ask = errors.length
      ? `The site check found ${errors.length} thing${errors.length === 1 ? "" : "s"} to fix (e.g. “${errors[0]!.message}”). Open ✓ Check to see them all.\n\nPublish anyway?`
      : "Publish your site? Visitors will see this version right away.";
    if (!(await confirmAction(ask, { okLabel: errors.length ? "Publish anyway" : "Publish" }))) return;
    setPublishing(true);
    try {
      const out = await api<Site>(`${path}/publish`, { method: "POST" });
      setLive({ changes: false, publishedAt: out.published_at });
      setError(undefined);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPublishing(false);
    }
  }

  // The media library: every photo and music file the business uploaded (and whether anything still uses it)
  const media = useMemo<MediaHost>(() => ({
    list: async () => (await api<{ url: string; name: string; kind: "image" | "audio" | "video"; size: number; uploaded_at: string; used: boolean }[]>(`/businesses/${business.id}/uploads`))
      .map((m) => ({ url: m.url, name: m.name, kind: m.kind, size: m.size, uploadedAt: m.uploaded_at, used: m.used })),
    remove: (m) => api(`/businesses/${business.id}/uploads/${encodeURIComponent(m.name)}`, { method: "DELETE" }),
  }), [business.id]);

  // Live editing with the rest of the team (others in Studio on this site at the same time)
  const team = useMemo(() => liveHost(path), [path]);

  // Version history for Studio's 🕘 History: every publish, and checkpoints saved by name (the draft is saved first)
  const versions = useMemo<VersionHost>(() => ({
    list: async () => (await api<Version[]>(`${path}/versions`)).map((v) => ({
      id: v.id, createdAt: v.created_at, kind: v.kind, label: v.label, by: v.published_by, live: v.live,
    })),
    load: async (id) => (await api<{ design: DesignDocument }>(`${path}/versions/${id}`)).design,
    checkpoint: async (label) => {
      clearTimeout(timer.current);
      if (!(await save())) throw new Error("Couldn't save your latest changes first. Try again.");
      await api(`${path}/versions`, { method: "POST", body: JSON.stringify({ label }) });
    },
  }), [path, save]);

  // Team comments on the design (kept apart from it; never on the live site)
  const me = useEmail() ?? "";
  const comments = useMemo<CommentHost>(() => {
    type Row = { id: string; parent_id: string | null; page_id: string; node_id: string | null; body: string; author: string; created_at: string; resolved_at: string | null; resolved_by: string | null };
    const out = (r: Row): StudioComment => ({ id: r.id, parentId: r.parent_id, pageId: r.page_id, nodeId: r.node_id, body: r.body, author: r.author, createdAt: r.created_at, resolvedAt: r.resolved_at, resolvedBy: r.resolved_by });
    return {
      me,
      list: async () => (await api<Row[]>(`${path}/comments`)).map(out),
      add: async (c) => out(await api<Row>(`${path}/comments`, { method: "POST", body: JSON.stringify({ page_id: c.pageId, node_id: c.nodeId, body: c.body, parent_id: c.parentId }) })),
      resolve: async (id, resolved) => { await api(`${path}/comments/${id}`, { method: "PATCH", body: JSON.stringify({ resolved }) }); },
      remove: async (id) => { await api<void>(`${path}/comments/${id}`, { method: "DELETE" }); },
    };
  }, [path, me]);

  // 🧭 The Studio Guide: step-by-step help from Claude through KIKI's API (Growth plans and up)
  const guide = useMemo<GuideHost>(() => ({
    status: () => api(`/businesses/${business.id}/assistant`),
    ask: (messages, context, onText, signal) => streamText(`/businesses/${business.id}/assistant/chat`, { messages, context }, onText, signal),
  }), [business.id]);

  // Passwords for password-protected pages (KIKI keeps only a hash; they never go into the design)
  const pageLocks = useMemo<PageLockHost>(() => ({
    list: async () => (await api<{ pages: string[] }>(`${path}/locks`)).pages,
    set: (pageId, password) => api<void>(`${path}/locks/${encodeURIComponent(pageId)}`, { method: "PUT", body: JSON.stringify({ password }) }),
    remove: (pageId) => api<void>(`${path}/locks/${encodeURIComponent(pageId)}`, { method: "DELETE" }),
  }), [path]);

  const label = { saved: "All changes saved", unsaved: "Unsaved changes…", saving: "Saving…", error: "Couldn't save" }[state];
  return (
    <div className="relative flex h-screen flex-col bg-[#1c1c1f]">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-white/10 bg-slate-950 px-3 text-sm text-white">
        <Link href={`/dashboard/${business.id}`} className="rounded px-2 py-1 text-slate-300 hover:bg-white/10 hover:text-white">← Dashboard</Link>
        <span className="rounded bg-indigo-500 px-2 py-0.5 text-xs font-bold tracking-wide">KIKI STUDIO</span>
        <span className="min-w-0 truncate font-medium">{business.name}</span>
        <span className={`ml-2 hidden text-xs sm:inline ${state === "error" ? "text-red-400" : "text-slate-400"}`} role="status">{label}</span>
        <span className="flex-1" />
        {error && <span className="hidden max-w-xs truncate text-xs text-red-400 md:inline" title={error}>{error}</span>}
        <span className="hidden text-xs text-slate-400 lg:inline">
          {live.changes ? (live.publishedAt ? "Changes not live yet" : "Not published yet") : "Live ✓"}
        </span>
        <a href={`/studio/${business.id}/preview`} target="kiki-studio-preview"
          title="Opens the design you're working on, full page. It updates by itself as you edit."
          onClick={() => { clearTimeout(timer.current); void save(); }}
          className="rounded-md px-3 py-1.5 font-semibold text-white ring-1 ring-white/30 hover:bg-white/10">
          Preview ↗
        </a>
        {primary && (
          <a href={siteUrl(primary.hostname)} target="_blank" rel="noreferrer" className="rounded px-2 py-1 text-slate-300 hover:bg-white/10 hover:text-white">View live site ↗</a>
        )}
        <button onClick={publish} disabled={publishing || (!live.changes && state === "saved")}
          className="rounded-md bg-indigo-500 px-3 py-1.5 font-semibold text-white hover:bg-indigo-400 disabled:opacity-40">
          {publishing ? "Publishing…" : "Publish"}
        </button>
      </header>
      {!doc && (
        <p className="bg-amber-100 px-4 py-2 text-sm text-amber-900">
          Your current homepage was made before KIKI Studio, so the editor starts fresh. Pick a template to begin; nothing changes for visitors until you publish.
        </p>
      )}
      <div className="min-h-0 flex-1">
        <KikiStudioEditor key={editorKey} initialDocument={doc ?? undefined} onChange={onChange} knownPaths={KIKI_PATHS} plugins={plugins} pluginsTitle="Live from KIKI"
          onUploadImage={(file) => uploadPhoto(business.id, file)}
          ai={aiOn ? aiHelp(business.id) : undefined}
          onDescribeImage={aiOn ? (src) => describeImage(business.id, src) : undefined}
          onUploadAudio={(file) => uploadAudio(business.id, file)}
          onUploadVideo={(file) => uploadVideo(business.id, file)}
          versions={versions}
          pageLocks={pageLocks}
          comments={comments}
          guide={guide}
          live={team}
          media={media}
          siteAddress={primary?.hostname}
          abStats={() => api(`/businesses/${business.id}/ab`)}
          savedSections={saved}
          onSaveSection={(name, fragment) => api<SavedSection>(`/businesses/${business.id}/saved-sections`, { method: "POST", body: JSON.stringify({ name, fragment }) })}
          onDeleteSection={(id) => api<void>(`/businesses/${business.id}/saved-sections/${id}`, { method: "DELETE" })}
          templates={templates} templateCategory={templateCategory(business.industry) ?? undefined} openTemplatesOnStart={!doc || !site.published_at} style={{ height: "100%" }} />
      </div>
    </div>
  );
}

function Message({ title, body, businessId, action }: { title: string; body: string; businessId: string; action?: { href: string; label: string } }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center">
      <span className="rounded bg-indigo-500 px-2 py-0.5 text-xs font-bold tracking-wide text-white">KIKI STUDIO</span>
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      <p className="max-w-md text-slate-600">{body}</p>
      <div className="mt-2 flex gap-3">
        {action && <Link href={action.href} className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white">{action.label}</Link>}
        <Link href={`/dashboard/${businessId}`} className="rounded-lg px-4 py-2 font-semibold text-slate-700 ring-1 ring-slate-300">Back to the dashboard</Link>
      </div>
    </div>
  );
}
