"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { PluginNode } from "@kiki-studio/schema";
import { ActionBar, SectionView, loadSection, type SectionData } from "@/components/shop/store-home";
import { blockFor, blockSettings } from "@/lib/kiki-blocks";
import { ContactSection, HoursSection } from "@/components/shop/store-hours";
import { NewsletterSection } from "@/components/shop/news-signup";
import { loadBusiness } from "@/lib/store";
import type { PublicBusiness } from "@/lib/types";

// The store's live data, fetched once per editor session (each block's settings redraw it instantly).
const cache = new Map<string, Promise<unknown>>();
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) cache.set(key, load());
  return cache.get(key) as Promise<T>;
}

/** In KIKI Studio's canvas: a KIKI live block drawn with the store's real, current data. */
export function BlockPreview({ node, host, interactive = false, base = "" }: { node: PluginNode; host: string | undefined; interactive?: boolean; base?: string }) {
  const block = blockFor(node.props.kind);
  const [business, setBusiness] = useState<PublicBusiness | null>();
  const [data, setData] = useState<SectionData | null>();

  useEffect(() => {
    if (!host || !block) return;
    let live = true;
    once(`b:${host}`, () => loadBusiness(host)).then(async (b) => {
      if (!live) return;
      setBusiness(b);
      if (b && block.kind !== "actions" && block.kind !== "hours" && block.kind !== "contact") {
        const d = await once(`d:${host}:${block.kind}`, () => loadSection(block.kind as Exclude<typeof block.kind, "actions" | "hours" | "contact" | "newsletter">, b, host));
        if (live) setData(d);
      }
    }, () => live && setBusiness(null));
    return () => {
      live = false;
    };
  }, [host, block]);

  if (!block) return <Note>This block isn&apos;t available.</Note>;
  if (!host) return <Note>Set up your store address first.</Note>;
  if (business === undefined || (block.kind !== "actions" && block.kind !== "hours" && block.kind !== "contact" && block.kind !== "newsletter" && business && data === undefined)) return <Note>{block.icon} Loading {block.label.toLowerCase()}…</Note>;
  if (!business) return <Note>Couldn&apos;t load your store. Is the KIKI API running?</Note>;

  const s = blockSettings(node.props.settings);
  const content = block.kind === "actions"
    ? <div className="pt-6"><ActionBar business={business} base={base} /></div>
    : block.kind === "hours" ? <HoursSection business={business} title={s.title || undefined} />
    : block.kind === "newsletter" ? <NewsletterSection host={host} storeName={business.name} title={s.title || undefined} text={s.text || undefined} button={s.button || undefined} askName={s.askName} preview />
    : block.kind === "contact" ? <ContactSection business={business} title={s.title || undefined} hours={s.hours} />
    : <SectionView section={block.kind} data={data!} business={business} host={host} base={base} options={{ title: s.title || undefined, count: s.count, link: s.link, area: s.area || undefined, overlay: interactive }} />;
  return (
    <div className="relative bg-white font-sans text-slate-900" style={{ "--store": `var(--ks-store, ${business.primary_color})` } as CSSProperties}>
      <Empty fallback={<Note>{block.kind === "contact"
        ? <>{block.icon} Contact details: add your address, phone and email in your dashboard (Store settings → Store profile), and they&apos;ll appear here.</>
        : block.kind === "partners"
        ? <>{block.icon} Partner tours{s.area ? ` in “${s.area}”` : ""}: none yet. Add the FareHarbor tours you sell in your dashboard (Tours → Affiliate links; your FareHarbor affiliate name goes in Tours → Agency profile){s.area ? ", with the place in their location" : ""}, and they&apos;ll appear here.</>
        : <>{block.icon} {block.label}: nothing to show yet. Add some in your dashboard and they&apos;ll appear here.</>}</Note>}>{content}</Empty>
      {/* In the editor, clicks select the block instead of following its links. */}
      {!interactive && <div className="absolute inset-0" aria-hidden />}
    </div>
  );
}

/** Shows `fallback` when the section draws nothing (e.g. no reviews yet). */
function Empty({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [empty, setEmpty] = useState(false);
  useEffect(() => {
    if (!el) return;
    const check = () => setEmpty(el.offsetHeight < 4);
    const watch = new ResizeObserver(check);
    watch.observe(el);
    check();
    return () => watch.disconnect();
  }, [el]);
  return (
    <>
      <div ref={setEl}>{children}</div>
      {empty && fallback}
    </>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <div style={{ border: "2px dashed #c7cbd4", borderRadius: 8, padding: 24, textAlign: "center", color: "#6b7280", fontSize: 14, fontFamily: "system-ui", background: "#fff" }}>
      {children}
    </div>
  );
}
