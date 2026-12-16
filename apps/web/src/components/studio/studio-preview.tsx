"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { optimizedSrcSet } from "@/lib/images";
import { AUDIO_SCRIPT, DesignRenderer, DISMISS_SCRIPT, FORM_SCRIPT, GATE_SCRIPT, LIGHTBOX_SCRIPT, MOTION_SCRIPT, POPUP_SCRIPT, SCHEDULE_SCRIPT, SEARCH_SCRIPT, WIDGETS_SCRIPT, hasAutoPopups } from "@kiki-studio/renderer";
import { messagesEndpoint } from "@/components/site-renderer";
import { parseDocument, type DesignDocument } from "@kiki-studio/schema";
import { BlockPreview } from "@/components/studio/block-preview";
import { Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { siteUrl } from "@/lib/industries";
import { useEmail } from "@/lib/session";
import type { BusinessDetail, Site } from "@/lib/types";

const REFRESH_MS = 3000;

/** The design being worked on in KIKI Studio (the unpublished draft), full page, with live data. Keeps itself
 * up to date while Studio is open in another tab, so you can watch changes as you make them. */
export function StudioPreview({ businessId, path }: { businessId: string; path: string }) {
  const router = useRouter();
  const email = useEmail();
  const [business, setBusiness] = useState<BusinessDetail>();
  const [doc, setDoc] = useState<DesignDocument | null>();
  const [status, setStatus] = useState<{ live: boolean; problem?: string }>({ live: false });

  useEffect(() => {
    if (email === null) router.replace("/login");
  }, [email, router]);

  useEffect(() => {
    if (!email) return;
    api<BusinessDetail>(`/businesses/${businessId}`).then(setBusiness, (e: Error) => setStatus({ live: false, problem: e.message }));
    let last = "";
    const load = () => {
      if (document.hidden) return;
      api<Site[]>(`/businesses/${businessId}/sites`).then((sites) => {
        const site = sites[0];
        if (!site) return setDoc(null);
        const raw = JSON.stringify(site.design);
        if (raw === last) return; // nothing changed: don't redraw
        last = raw;
        const parsed = parseDocument(site.design);
        setDoc(parsed.success ? parsed.data : null);
        setStatus({ live: !site.has_changes });
      }, (e: Error) => setStatus((s) => ({ ...s, problem: e.message })));
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [businessId, email]);

  // Pop-ups that open by themselves: the page draws in the browser here, so start them (once per page shown)
  const pageKey = doc ? `${path}:${hasAutoPopups(doc)}` : "";
  useEffect(() => {
    if (!pageKey.endsWith("true")) return;
    const timer = setTimeout(() => new Function(POPUP_SCRIPT)(), 50);
    return () => clearTimeout(timer);
  }, [pageKey]);

  // Music and sound effects: the page draws in the browser here, so start them once it's on screen
  const hasDoc = !!doc;
  useEffect(() => {
    if (!hasDoc) return;
    const timer = setTimeout(() => {
      if (document.querySelector("[data-ks-audio]")) new Function(AUDIO_SCRIPT)();
      new Function(FORM_SCRIPT)(); // contact forms send for real here (to your Messages)
      new Function(WIDGETS_SCRIPT)(); // slideshows and countdowns (it keeps watching the page, so redraws are fine)
      new Function(MOTION_SCRIPT)(); // tilting cards and headline effects (also keeps watching)
    }, 50);
    return () => clearTimeout(timer);
  }, [hasDoc]);

  // Scheduled blocks (each page has its own), privacy cards' Load buttons and search boxes: started here too
  useEffect(() => {
    if (!hasDoc) return;
    const timer = setTimeout(() => {
      if (document.querySelector("[data-ks-when]")) new Function(SCHEDULE_SCRIPT)();
      if (document.querySelector("[data-ks-consent]")) new Function(GATE_SCRIPT)();
      if (document.querySelector("[data-ks-search-index]")) new Function(SEARCH_SCRIPT)();
      if (document.querySelector("[data-ks-zoom]")) new Function(LIGHTBOX_SCRIPT)();
      if (document.querySelector("[data-ks-dismiss-keys]")) new Function(DISMISS_SCRIPT)();
    }, 50);
    return () => clearTimeout(timer);
  }, [hasDoc, path]);

  if (status.problem && !doc) return <p className="p-10 text-center text-slate-600">{status.problem}</p>;
  if (!business || doc === undefined) return <Loading label="Loading your preview…" />;
  const host = business.domains.find((d) => d.is_primary)?.hostname;
  const base = `/studio/${businessId}/preview`;
  const page = doc?.pages.find((p) => p.path === path);

  // Studio pages stay in the preview; store pages (#/book, #/products...) open on the live store.
  const linkTo = (href: string) => {
    if (!href.startsWith("#/")) return href;
    const target = href.slice(1);
    if (doc?.pages.some((p) => p.path === target)) return target === "/" ? base : `${base}${target}`;
    return host ? `${siteUrl(host)}${target}` : "#";
  };

  return (
    <div className="min-h-screen bg-white">
      <div className="sticky top-0 z-50 flex flex-wrap items-center gap-3 bg-slate-950 px-4 py-2 text-sm text-white">
        <span className="rounded bg-amber-400 px-2 py-0.5 text-xs font-bold tracking-wide text-slate-900">PREVIEW</span>
        <span className="text-slate-300">
          {status.live ? "This is what visitors see." : "Your draft: visitors don't see these changes until you publish."}
        </span>
        <span className="hidden text-xs text-slate-500 sm:inline">Updates by itself as you edit</span>
        <span className="flex-1" />
        {doc && doc.pages.length > 1 && (
          <span className="flex gap-1">
            {doc.pages.map((p) => (
              <a key={p.id} href={p.path === "/" ? base : `${base}${p.path}`}
                className={`rounded px-2 py-1 text-xs ${p.path === path ? "bg-white/15 text-white" : "text-slate-300 hover:bg-white/10"}`}>{p.name}</a>
            ))}
          </span>
        )}
        <Link href={`/studio/${businessId}`} className="rounded-md bg-indigo-500 px-3 py-1 font-semibold hover:bg-indigo-400">Back to Studio</Link>
      </div>
      {!doc ? (
        <p className="p-10 text-center text-slate-600">There&apos;s nothing to preview yet. Design your site in KIKI Studio first.</p>
      ) : !page ? (
        <p className="p-10 text-center text-slate-600">This page doesn&apos;t exist in your design. <Link href={base} className="font-semibold text-indigo-600">Go to the home page</Link></p>
      ) : (
        <div style={{ "--store": doc.theme.primaryColor } as CSSProperties}>
          <DesignRenderer doc={doc} pageId={page.id} linkTo={linkTo} formEndpoint={host ? messagesEndpoint(host) : undefined} scripts={false} imageSrcSet={optimizedSrcSet}
            renderPlugin={(node) => <BlockPreview node={node} host={host} interactive base={host ? siteUrl(host) : ""} />} />
        </div>
      )}
    </div>
  );
}
