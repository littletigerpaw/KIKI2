import path from "node:path";
import type { NextConfig } from "next";

// Security headers on every page (dashboards and stores). PLAN.md 8b: a full Content Security Policy
// comes once Stripe, ad pixels and Studio scripts are final; for now only framing is restricted.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" }, // other sites can't show KIKI pages inside theirs
  { key: "X-Frame-Options", value: "SAMEORIGIN" }, // the same, for older browsers
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), interest-cohort=()" }, // camera: barcode scanning
  ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  cacheComponents: true,
  experimental: {
    // Instant-navigation checks (development only) for the routes that ask for them: the storefront pages do
    // (instant = true); the dashboard draws in the browser (it needs the signed-in user), so the server can't check it.
    instantInsights: { validationLevel: "manual-warning" },
  },
  partialPrefetching: true,
  turbopack: {
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
