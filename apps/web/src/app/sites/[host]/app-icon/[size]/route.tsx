import { ImageResponse } from "next/og";
import { API_URL } from "@/lib/config";
import { loadBusiness, toHost } from "@/lib/store";

/** KIKI's own uploads are fetched here and passed in directly: the image renderer won't fetch from
 * private addresses (like the API on this computer). Other addresses are used as they are. */
async function inline(url: string): Promise<string> {
  if (!url.startsWith(`${API_URL}/uploads/`)) return url;
  const res = await fetch(url);
  if (!res.ok) throw new Error("image missing");
  const type = res.headers.get("content-type") ?? "image/png";
  return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
}

const SIZES = [180, 192, 512, 1024];

// The app's icon: the store's logo on white, or its initials on its brand color.
export async function GET(_: Request, { params }: { params: Promise<{ host: string; size: string }> }) {
  const { host, size: raw } = await params;
  const size = SIZES.includes(Number(raw)) ? Number(raw) : 192;
  const b = await loadBusiness(toHost(host));
  if (!b) return new Response("Not found", { status: 404 });
  // The icon designed in the dashboard, if there is one
  if (b.app_icon) {
    const src = await inline(b.app_icon).catch(() => null);
    if (src) return new ImageResponse(
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" style={{ width: "100%", height: "100%" }} />,
      { width: size, height: size, headers: { "Cache-Control": "public, max-age=3600" } },
    );
  }
  const logo = b.contact.logo_url ? await inline(b.contact.logo_url).catch(() => null) : null;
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
