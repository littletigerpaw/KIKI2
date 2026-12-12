import { ImageResponse } from "next/og";
import { loadBusiness, toHost } from "@/lib/store";

const SIZES = [180, 192, 512];

// The app's icon: the store's logo on white, or its initials on its brand color.
export async function GET(_: Request, { params }: { params: Promise<{ host: string; size: string }> }) {
  const { host, size: raw } = await params;
  const size = SIZES.includes(Number(raw)) ? Number(raw) : 192;
  const b = await loadBusiness(toHost(host));
  if (!b) return new Response("Not found", { status: 404 });
  const logo = b.contact.logo_url;
  const initials = b.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "K";
  return new ImageResponse(
    logo ? (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" style={{ width: "70%", height: "70%", objectFit: "contain" }} />
      </div>
    ) : (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: b.primary_color, color: "#ffffff", fontSize: size * 0.42, fontWeight: 700 }}>
        {initials}
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
