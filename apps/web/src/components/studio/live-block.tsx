import { ActionBar, StoreSection } from "@/components/shop/store-home";
import { blockFor, blockSettings } from "@/lib/kiki-blocks";
import type { PublicBusiness } from "@/lib/types";

/** Draws one KIKI live block (a Studio plugin node) with the store's live data. Server-rendered. */
export function LiveBlock({ kind, settings, business, host, base }: {
  kind: string; settings: Record<string, string | number | boolean>; business: PublicBusiness; host: string; base: string;
}) {
  const block = blockFor(kind);
  if (!block) return null;
  if (block.kind === "actions") return <div className="pt-6"><ActionBar business={business} base={base} /></div>;
  const s = blockSettings(settings);
  return <StoreSection section={block.kind} business={business} host={host} base={base} options={{ title: s.title || undefined, count: s.count, link: s.link }} />;
}
