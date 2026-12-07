"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { BusinessContext, useBusiness } from "@/components/business-context";
import { ClockBar } from "@/components/clock-bar";
import { Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { INDUSTRY_ICONS } from "@/lib/industries";
import type { BusinessDetail } from "@/lib/types";

export function BusinessShell({ children }: { children: ReactNode }) {
  const { businessId } = useParams<{ businessId: string }>();
  // A fresh start (and a fresh load) whenever you switch business.
  return (
    <Loader key={businessId} businessId={businessId}>
      {children}
    </Loader>
  );
}

function Loader({ businessId, children }: { businessId: string; children: ReactNode }) {
  // Only ever rendered in the browser (see business-shell-lazy.tsx), where the sign-in lives.
  const [loaded] = useState(() => api<BusinessDetail>(`/businesses/${businessId}`));
  const [override, setBusiness] = useState<BusinessDetail>();

  return (
    <BusinessContext.Provider value={{ loaded, override, setBusiness }}>
      <Suspense fallback={<Loading />}>
        <Header />
        <div className="mt-8 lg:grid lg:grid-cols-[210px_1fr] lg:gap-10">
          <aside className="lg:sticky lg:top-6 lg:h-fit"><SideNav /></aside>
          <div className="min-w-0">{children}</div>
        </div>
      </Suspense>
    </BusinessContext.Provider>
  );
}

interface NavItem { href: string; label: string; external?: boolean }
interface NavGroup { title: string | null; items: NavItem[] }

/** The dashboard's menu, grouped by what you're doing. Only the tools a business uses appear. */
function useNav(): NavGroup[] {
  const { business } = useBusiness();
  const on = (module: string) => business.modules.some((m) => m.module === module && m.enabled);
  const manager = business.role !== "staff";
  const root = `/dashboard/${business.id}`;
  const groups: NavGroup[] = [
    { title: null, items: [{ href: root, label: "Overview" }] },
    {
      title: "Sell",
      items: [
        ...(on("products") ? [{ href: `${root}/products`, label: "Products" }, { href: `${root}/orders`, label: "Online orders" }] : []),
        { href: `${root}/in-person`, label: "In-person sales" },
        { href: `/register/${business.id}`, label: "Open Register ↗", external: true },
        ...(on("products") ? [{ href: `${root}/sales`, label: "Discounts & sales" }] : []),
        ...(on("gift_cards") ? [{ href: `${root}/gift-cards`, label: "Gift cards" }] : []),
      ],
    },
    { title: "Food", items: on("menu") ? [{ href: `${root}/kitchen`, label: "Kitchen" }, { href: `${root}/menu`, label: "Menu" }] : [] },
    {
      title: "Bookings & experiences",
      items: [
        ...(on("bookings") || on("reservations") ? [{ href: `${root}/bookings`, label: on("bookings") ? "Bookings" : "Reservations" }] : []),
        ...(on("tours") ? [{ href: `${root}/tours`, label: "Tours" }] : []),
        ...(on("events") ? [{ href: `${root}/events`, label: "Events" }] : []),
        ...(on("rentals") ? [{ href: `${root}/rentals`, label: "Rentals" }] : []),
        ...(on("memberships") ? [{ href: `${root}/memberships`, label: "Memberships" }] : []),
        ...(on("waivers") ? [{ href: `${root}/waivers`, label: "Waivers & forms" }] : []),
      ],
    },
    { title: "Real estate", items: on("listings") ? [{ href: `${root}/listings`, label: "Listings" }] : [] },
    {
      title: "Customers",
      items: [
        ...(on("invoices") ? [{ href: `${root}/invoices`, label: "Quotes & invoices" }] : []),
        ...(on("reviews") ? [{ href: `${root}/reviews`, label: "Reviews" }] : []),
        ...(on("reminders") ? [{ href: `${root}/reminders`, label: "Reminders" }] : []),
        ...(manager ? [{ href: `${root}/marketing`, label: "Marketing" }] : []),
      ],
    },
    { title: "Team", items: [{ href: `${root}/timeclock`, label: "Time clock" }] },
    { title: "Business", items: manager ? [{ href: `${root}/settings`, label: "Store settings" }, { href: `${root}/billing`, label: "Plan & billing" }] : [] },
  ];
  return groups.filter((g) => g.items.length);
}

function Header() {
  const { business } = useBusiness();
  return (
    <>
      <div className="flex items-center gap-4">
        <span className="flex size-12 items-center justify-center rounded-xl bg-white text-2xl shadow-sm ring-1 ring-slate-200">
          {INDUSTRY_ICONS[business.industry] ?? "✨"}
        </span>
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{business.name}</h1>
          <p className="text-sm text-slate-500 capitalize">
            {business.plan} plan · {business.role}
          </p>
        </div>
      </div>
      <ClockBar businessId={business.id} />
    </>
  );
}

function SideNav() {
  const { business } = useBusiness();
  const pathname = usePathname();
  const router = useRouter();
  const groups = useNav();
  const root = `/dashboard/${business.id}`;
  const active = (href: string) => (href === root ? pathname === root : pathname.startsWith(href));
  const all = groups.flatMap((g) => g.items);
  return (
    <>
      {/* Phones and small tablets: one menu. */}
      <select
        aria-label="Go to"
        className="mb-6 w-full rounded-lg border-0 bg-white px-3 py-2.5 text-sm font-medium shadow-sm ring-1 ring-slate-200 lg:hidden"
        value={all.find((i) => !i.external && active(i.href))?.href ?? root}
        onChange={(e) => router.push(e.target.value)}
      >
        {groups.map((g) => (
          <optgroup key={g.title ?? "top"} label={g.title ?? business.name}>
            {g.items.map((i) => <option key={i.href} value={i.href}>{i.label}</option>)}
          </optgroup>
        ))}
      </select>
      {/* Larger screens: a grouped sidebar. */}
      <nav className="hidden space-y-5 lg:block" aria-label="Dashboard">
        {groups.map((g) => (
          <div key={g.title ?? "top"}>
            {g.title && <p className="mb-1 px-3 text-xs font-semibold tracking-wide text-slate-400 uppercase">{g.title}</p>}
            <ul className="space-y-0.5">
              {g.items.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} className={`block rounded-lg px-3 py-1.5 text-sm font-medium ${!i.external && active(i.href) ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200" : i.external ? "text-indigo-600 hover:bg-white/60" : "text-slate-600 hover:bg-white/60 hover:text-slate-900"}`}>
                    {i.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );
}
