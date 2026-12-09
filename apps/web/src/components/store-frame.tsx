import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { CartLink } from "@/components/shop/cart-link";
import { MarketingTags } from "@/components/shop/marketing-tags";
import { StoreHours } from "@/components/shop/store-hours";
import type { PublicBusiness } from "@/lib/types";

// The bar above and below every page of a store: its name, shop, cart, the customer's
// account, and a quiet link for employees.
export function StoreFrame({ business, base, children }: { business: PublicBusiness; base: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-white" style={{ "--store": business.primary_color } as CSSProperties}>
      <header className="border-b border-slate-100 print:hidden">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
          <Link href={base || "/"} className="font-semibold text-slate-900">
            {business.name}
          </Link>
          {business.sells_online && (
            <Link href={`${base}/products`} className="text-sm text-slate-600 hover:text-slate-900">
              Shop
            </Link>
          )}
          {business.has_tours && (
            <Link href={`${base}/tours`} className="text-sm text-slate-600 hover:text-slate-900">
              Tours
            </Link>
          )}
          {business.has_rentals && (
            <Link href={`${base}/rentals`} className="text-sm text-slate-600 hover:text-slate-900">
              Rentals
            </Link>
          )}
          {business.has_events && (
            <Link href={`${base}/events`} className="text-sm text-slate-600 hover:text-slate-900">
              Events
            </Link>
          )}
          {business.has_memberships && (
            <Link href={`${base}/memberships`} className="text-sm text-slate-600 hover:text-slate-900">
              Memberships
            </Link>
          )}
          {business.has_packs && (
            <Link href={`${base}/packs`} className="text-sm text-slate-600 hover:text-slate-900">
              Class packs
            </Link>
          )}
          {business.has_gift_cards && (
            <Link href={`${base}/gift-cards`} className="text-sm text-slate-600 hover:text-slate-900">
              Gift cards
            </Link>
          )}
          {business.has_reviews && (
            <Link href={`${base}/reviews`} className="text-sm text-slate-600 hover:text-slate-900">
              Reviews
            </Link>
          )}
          {business.has_listings && (
            <Link href={`${base}/listings`} className="text-sm text-slate-600 hover:text-slate-900">
              Listings
            </Link>
          )}
          {business.takes_orders && (
            <Link href={`${base}/menu`} className="text-sm text-slate-600 hover:text-slate-900">
              Menu
            </Link>
          )}
          {business.takes_reservations && (
            <Link href={`${base}/reserve`} className="text-sm text-slate-600 hover:text-slate-900">
              Reserve
            </Link>
          )}
          {business.has_schedule && (
            <Link href={`${base}/schedule`} className="text-sm text-slate-600 hover:text-slate-900">
              Schedule
            </Link>
          )}
          {business.takes_bookings && (
            <>
              <Link href={`${base}/book`} className="text-sm text-slate-600 hover:text-slate-900">
                Book
              </Link>
              <Link href={`${base}/team`} className="text-sm text-slate-600 hover:text-slate-900">
                Our team
              </Link>
            </>
          )}
          <div className="ml-auto flex items-center gap-5 text-sm font-semibold">
            <Link href={`${base}/account`} className="text-slate-600 hover:text-slate-900">
              Account
            </Link>
            {business.sells_online && <CartLink host={business.hostname} base={base} />}
          </div>
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="border-t border-slate-100 print:hidden">
        <StoreHours business={business} />
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 text-xs text-slate-400">
          <span>
            © {business.name} · Made with <span className="font-semibold text-indigo-500">KIKI</span>
            {business.credentials.length > 0 && <span className="block pt-1 text-slate-400">{business.credentials.join(" · ")}</span>}
          </span>
          <Link href={`${base}/staff`} className="hover:text-slate-600">
            Employee login
          </Link>
        </div>
      </footer>
      <MarketingTags business={business} />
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
