import { NextResponse, type NextRequest } from "next/server";

const PLATFORM_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_DOMAIN ?? "kiki.localhost";

// Storefronts: a visitor opening <slug>.kiki.localhost (or later a business's own domain)
// sees that business's published site. Everything else is the KIKI dashboard.
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (!host.endsWith(`.${PLATFORM_DOMAIN}`)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/sites/${host}${request.nextUrl.pathname === "/" ? "" : request.nextUrl.pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico).*)"],
};
