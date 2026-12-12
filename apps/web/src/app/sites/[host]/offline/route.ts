import { loadBusiness, toHost } from "@/lib/store";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Shown by the installed app when there's no internet connection.
export async function GET(_: Request, { params }: { params: Promise<{ host: string }> }) {
  const b = await loadBusiness(toHost((await params).host));
  const name = esc(b?.name ?? "This site");
  const color = /^#[0-9a-fA-F]{3,8}$/.test(b?.primary_color ?? "") ? b!.primary_color : "#4f46e5";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name}: offline</title>
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;font-family:system-ui,sans-serif;text-align:center;padding:24px;color:#0f172a}
b{font-size:24px}p{margin:0;color:#64748b}button{margin-top:12px;padding:12px 22px;border:0;border-radius:999px;background:${color};color:#fff;font:600 16px system-ui;min-height:44px}</style></head>
<body><b>${name}</b><p>You're offline. Check your connection and try again.</p><button onclick="location.reload()">Try again</button></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
