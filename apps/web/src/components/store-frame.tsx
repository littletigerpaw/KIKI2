import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { CartLink } from "@/components/shop/cart-link";
import { MarketingTags } from "@/components/shop/marketing-tags";
import { NewsSignup } from "@/components/shop/news-signup";
import { StoreHours } from "@/components/shop/store-hours";
import { StoreNav } from "@/components/shop/store-nav";
import { RegisterApp } from "@/components/shop/store-app";
import { headerAction, storeLinks } from "@/lib/store-links";
import type { PublicBusiness } from "@/lib/types";

// The bar above and below every page of a store: its name, shop, cart, the customer's
// account, and a quiet link for employees.
/** Account and cart, added to the end of a site's own (KIKI Studio) menu. */
export function StoreMenuExtras({ business, base }: { business: PublicBusiness; base: string }) {
  return (
    <span className="flex items-center gap-4 [&_a]:!text-inherit">
      <Link href={`${base}/account`}>Account</Link>
      {business.sells_online && <CartLink host={business.hostname} base={base} />}
    </span>
  );
}

/** `header`: the site's own menu instead of KIKI's bar (null: none, the page draws its own). */
export function StoreFrame({ business, base, header, footer, children }: { business: PublicBusiness; base: string; header?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-white" style={{ "--store": business.primary_color } as CSSProperties}>
      {header !== undefined ? header : <StoreNav
        name={business.name}
        logo={business.contact.logo_url}
        home={base || "/"}
        links={storeLinks(business, base)}
        action={headerAction(business, base)}
        account={`${base}/account`}
        cart={business.sells_online ? <CartLink host={business.hostname} base={base} /> : undefined}
      />}
      <div className="flex-1">{children}</div>
      <footer className="border-t border-slate-100 print:hidden">
        {footer ?? (
          <>
            <NewsSignup host={business.hostname} storeName={business.name} />
            <StoreHours business={business} />
          </>
        )}
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 text-xs text-slate-400">
          <span>
            © {business.name} · Made with <span className="font-semibold text-indigo-500">KIKI</span>
            {business.credentials.length > 0 && <span className="block pt-1 text-slate-400">{business.credentials.join(" · ")}</span>}
          </span>
          <span className="flex gap-4">
            <Link href={`${base}/app`} className="font-medium text-slate-500 hover:text-slate-700">📱 Get our app</Link>
            <a href="#cookies" className="hover:text-slate-600">Cookie settings</a>
            <Link href={`${base}/staff`} className="hover:text-slate-600">
              Employee login
            </Link>
          </span>
        </div>
      </footer>
      <MarketingTags business={business} />
      <RegisterApp base={base} />
    </div>
  );
}

export function StoreNotFound({ host, message = "No site at this address" }: { host: string; message?: string }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-2xl font-semibold">{message}</h1>
      <p className="text-gray-500">{host}</p>
    </main>
  );
}
