"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { KikiStudioEditor, templates as generalTemplates, type PluginDefinition } from "@kiki-studio/editor";
import { parseDocument, type DesignDocument } from "@kiki-studio/schema";
import { BlockPreview } from "@/components/studio/block-preview";
import { Loading } from "@/components/ui";
import { api, uploadAudio, uploadPhoto } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { siteUrl } from "@/lib/industries";
import { KIKI_BLOCKS } from "@/lib/kiki-blocks";
import { industryTemplates, templateCategory } from "@/lib/studio-templates";
import { useEmail } from "@/lib/session";
import type { Billing, BusinessDetail, Site } from "@/lib/types";

type SaveState = "saved" | "unsaved" | "saving" | "error";

/** KIKI's live blocks for this business (only for the tools it uses), as Studio plugins. */
function livePlugins(business: BusinessDetail, host: string | undefined): PluginDefinition[] {
  const on = (m: string) => business.modules.some((x) => x.module === m && x.enabled);
  return KIKI_BLOCKS.filter((b) => !b.modules.length || b.modules.some(on)).map((b) => ({
    kind: b.kind,
    label: b.label,
    icon: b.icon,
    description: `${b.description} Always shows your latest; nothing to update by hand.`,
    defaults: { title: b.title ?? "", ...(b.count ? { count: b.count } : {}), link: true },
    fields: b.kind === "actions" ? [] : [
      { key: "title", label: "Heading (blank = the usual one)", type: "text" as const },
      ...(b.count ? [{ key: "count", label: "How many to show", type: "number" as const, min: 1, max: 24 }] : []),
      ...(b.kind !== "plans" && b.kind !== "gift" ? [{ key: "link", label: "Show the “See all” link", type: "toggle" as const }] : []),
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

interface Loaded { business: BusinessDetail; site: Site | null; billing: Billing | null; doc: DesignDocument | null }

function Loaded({ businessId }: { businessId: string }) {
  const [data, setData] = useState<Loaded>();
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    Promise.all([
      api<BusinessDetail>(`/businesses/${businessId}`),
      api<Site[]>(`/businesses/${businessId}/sites`),
      api<Billing>(`/businesses/${businessId}/billing`).catch(() => null),
    ]).then(([business, sites, billing]) => {
      const site = sites[0] ?? null;
      const parsed = site ? parseDocument(site.design) : null;
      setData({ business, site, billing, doc: parsed?.success ? parsed.data : null });
    }, (err: Error) => setProblem(err.message));
  }, [businessId]);

  if (problem) return <Message title="Can't open KIKI Studio" body={problem} businessId={businessId} />;
  if (!data) return <Loading label="Opening KIKI Studio…" />;
  const { business, site, billing, doc } = data;
  if (business.role === "staff") return <Message title="Ask an owner or manager" body="Only owners and managers can design the site." businessId={businessId} />;
  if (billing?.studio_live && !billing.studio_access) {
    return <Message title="Get KIKI Studio" businessId={businessId}
      body="Design every page of your site yourself, with a one-time purchase. Or have KIKI design it for you."
      action={{ href: `/dashboard/${businessId}/billing`, label: "See the options" }} />;
  }
  if (!site) return <Message title="No site yet" body="This business doesn't have a site to design yet." businessId={businessId} />;
  return <Editor business={business} site={site} doc={doc} />;
}

function Editor({ business, site, doc }: { business: BusinessDetail; site: Site; doc: DesignDocument | null }) {
  const path = `/businesses/${business.id}/sites/${site.id}`;
  const [state, setState] = useState<SaveState>("saved");
  const [live, setLive] = useState({ changes: site.has_changes ?? !site.published_at, publishedAt: site.published_at });
  const [error, setError] = useState<string>();
  const [publishing, setPublishing] = useState(false);
  const latest = useRef<DesignDocument | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const primary = business.domains.find((d) => d.is_primary);
  const [plugins] = useState(() => livePlugins(business, primary?.hostname));
  // Every industry's designs (their own industry's open first), then Studio's general ones
  const [templates] = useState(() => [...industryTemplates(business.name), ...generalTemplates]);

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
    setState("unsaved");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_AFTER_MS);
  }, [save]);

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
    if (!(await confirmAction("Publish your site? Visitors will see this version right away.", { okLabel: "Publish" }))) return;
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

  const label = { saved: "All changes saved", unsaved: "Unsaved changes…", saving: "Saving…", error: "Couldn't save" }[state];
  return (
    <div className="flex h-screen flex-col bg-[#1c1c1f]">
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
        <KikiStudioEditor initialDocument={doc ?? undefined} onChange={onChange} plugins={plugins} pluginsTitle="Live from KIKI"
          onUploadImage={(file) => uploadPhoto(business.id, file)}
          onUploadAudio={(file) => uploadAudio(business.id, file)}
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
