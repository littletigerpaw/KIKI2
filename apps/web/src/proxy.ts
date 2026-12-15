import { NextResponse, type NextRequest } from "next/server";
import { isStoreHost } from "@/lib/config";
import { storeRedirect } from "@/lib/redirects";

// Storefronts: a visitor opening <slug>.kiki.localhost or a business's own domain (www.luna.com)
// sees that business's website, customer account (/account) and employee login (/staff).
// Employees who sign in there use the dashboard on the same address (/dashboard).
// Everything on other addresses is KIKI itself.
export async function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (!isStoreHost(host)) return NextResponse.next(); // KIKI itself (an unknown store address shows "not found")

  const { pathname } = request.nextUrl;
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) return NextResponse.next();
  if (pathname.startsWith("/register/")) return NextResponse.next(); // KIKI Register (staff at the counter)

  // Redirects the owner set up in KIKI Studio (or Studio added when a page moved): a real 308 before anything is drawn
  if (request.method === "GET" || request.method === "HEAD") {
    const to = await storeRedirect(host, pathname);
    if (to) {
      // On the visitor's own address (behind Cloud Run the request URL is the server's), https unless told otherwise
      const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || request.nextUrl.protocol.replace(":", "");
      const origin = `${proto === "http" ? "http" : "https"}://${request.headers.get("x-forwarded-host") ?? request.headers.get("host")}`;
      const target = /^https?:\/\//i.test(to) ? new URL(to) : new URL(to + request.nextUrl.search, origin);
      return NextResponse.redirect(target, 308);
    }
  }

  const url = request.nextUrl.clone();
  url.pathname = `/sites/${host}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico).*)"],
};
