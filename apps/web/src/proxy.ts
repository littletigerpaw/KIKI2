import { NextResponse, type NextRequest } from "next/server";

const PLATFORM_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_DOMAIN ?? "kiki.localhost";

// Storefronts: a visitor opening <slug>.kiki.localhost (or later a business's own domain)
// sees that business's website, customer account (/account) and employee login (/staff).
// Employees who sign in there use the dashboard on the same address (/dashboard).
// Everything on other addresses is KIKI itself.
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (!host.endsWith(`.${PLATFORM_DOMAIN}`)) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/sites/${host}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico).*)"],
};
