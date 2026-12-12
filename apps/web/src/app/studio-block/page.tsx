import type { CSSProperties } from "react";
import { LiveBlock } from "@/components/studio/live-block";
import { ReportHeight } from "@/components/studio/report-height";
import { loadBusiness, toHost } from "@/lib/store";

// One KIKI live block, drawn with the store's live data, for KIKI Studio's editor preview (in a frame on
// KIKI's own address, which is the only place allowed to frame it). Public store data only.
export const metadata = { robots: { index: false, follow: false } };

export default async function StudioBlock({ searchParams }: PageProps<"/studio-block">) {
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const host = toHost(one("host"));
  const business = host ? await loadBusiness(host) : null;
  if (!business) return <p style={{ padding: 16, fontFamily: "system-ui", color: "#64748b" }}>Store not found.</p>;
  const settings = { title: one("title"), count: Number(one("count")) || 0, link: one("link") !== "0" };
  return (
    <div className="bg-white" style={{ "--store": business.primary_color } as CSSProperties}>
      <LiveBlock kind={one("kind")} settings={settings} business={business} host={host} base="" />
      <ReportHeight id={one("id")} />
    </div>
  );
}
