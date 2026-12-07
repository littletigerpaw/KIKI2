import { NextResponse, type NextRequest } from "next/server";
import { isStoreHost } from "@/lib/config";

// Storefronts: a visitor opening <slug>.kiki.localhost or a business's own domain (www.luna.com)
// sees that business's website, customer account (/account) and employee login (/staff).
// Employees who sign in there use the dashboard on the same address (/dashboard).
// Everything on other addresses is KIKI itself.
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (!isStoreHost(host)) return NextResponse.next(); // KIKI itself (an unknown store address shows "not found")

  const { pathname } = request.nextUrl;
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) return NextResponse.next();
  if (pathname.startsWith("/register/")) return NextResponse.next(); // KIKI Register (staff at the counter)

  const url = request.nextUrl.clone();
  url.pathname = `/sites/${host}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico).*)"],
};
