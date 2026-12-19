import { ActionBar, StoreSection } from "@/components/shop/store-home";
import { ContactSection, HoursSection } from "@/components/shop/store-hours";
import { NewsletterSection } from "@/components/shop/news-signup";
import { blockFor, blockSettings } from "@/lib/kiki-blocks";
import type { CSSProperties } from "react";
import type { PublicBusiness } from "@/lib/types";

/** Draws one KIKI live block (a Studio plugin node) with the store's live data. Server-rendered. */
export function LiveBlock({ kind, settings, business, host, base }: {
  kind: string; settings: Record<string, string | number | boolean>; business: PublicBusiness; host: string; base: string;
}) {
  const block = blockFor(kind);
  if (!block) return null;
  // The design's brand color when the page gives one (readable with white words), else the store's
  const color = { "--store": `var(--ks-store, ${business.primary_color})` } as CSSProperties;
  // Its own white background: live sections use dark text, so they stay readable on dark designs too.
  if (block.kind === "actions") return <div className="bg-white pt-6 text-slate-900" style={color}><ActionBar business={business} base={base} /></div>;
  const s = blockSettings(settings);
  if (block.kind === "contact") return <div className="bg-white text-slate-900" style={color}><ContactSection business={business} title={s.title || undefined} hours={s.hours} /></div>;
  if (block.kind === "newsletter") return <div className="bg-white text-slate-900" style={color}><NewsletterSection host={host} storeName={business.name} title={s.title || undefined} text={s.text || undefined} button={s.button || undefined} askName={s.askName} /></div>;
  if (block.kind === "hours") return <div className="bg-white text-slate-900" style={color}><HoursSection business={business} title={s.title || undefined} /></div>;
  return (
    <div className="bg-white text-slate-900" style={color}>
      <StoreSection section={block.kind as Exclude<typeof block.kind, "actions" | "hours" | "contact" | "newsletter">} business={business} host={host} base={base} options={{ title: s.title || undefined, count: s.count, link: s.link, area: s.area || undefined }} />
    </div>
  );
}
