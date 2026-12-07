"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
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
        {children}
      </Suspense>
    </BusinessContext.Provider>
  );
}

function Header() {
  const { business } = useBusiness();
  const pathname = usePathname();
  const sells = business.modules.some((m) => m.module === "products" && m.enabled);
  const on = (module: string) => business.modules.some((m) => m.module === module && m.enabled);
  const books = on("bookings") || on("reservations");
  const root = `/dashboard/${business.id}`;
  const tabs = [
    { href: root, label: "Overview" },
    ...(sells
      ? [
          { href: `${root}/products`, label: "Products" },
          { href: `${root}/sales`, label: "Sales" },
          { href: `${root}/orders`, label: "Orders" },
        ]
      : []),
    ...(on("menu")
      ? [
          { href: `${root}/kitchen`, label: "Kitchen" },
          { href: `${root}/menu`, label: "Menu" },
        ]
      : []),
    ...(on("tours") ? [{ href: `${root}/tours`, label: "Tours" }] : []),
    ...(on("events") ? [{ href: `${root}/events`, label: "Events" }] : []),
    ...(on("rentals") ? [{ href: `${root}/rentals`, label: "Rentals" }] : []),
    ...(on("memberships") ? [{ href: `${root}/memberships`, label: "Memberships" }] : []),
    ...(on("gift_cards") ? [{ href: `${root}/gift-cards`, label: "Gift cards" }] : []),
    ...(on("reviews") ? [{ href: `${root}/reviews`, label: "Reviews" }] : []),
    ...(on("invoices") ? [{ href: `${root}/invoices`, label: "Quotes & invoices" }] : []),
    ...(on("waivers") ? [{ href: `${root}/waivers`, label: "Waivers" }] : []),
    ...(on("reminders") ? [{ href: `${root}/reminders`, label: "Reminders" }] : []),
    ...(books ? [{ href: `${root}/bookings`, label: on("bookings") ? "Bookings" : "Reservations" }] : []),
    ...(on("listings") ? [{ href: `${root}/listings`, label: "Listings" }] : []),
    ...(business.role !== "staff" ? [{ href: `${root}/marketing`, label: "Marketing" }] : []),
    { href: `${root}/pos`, label: "Point of sale" },
    { href: `${root}/timeclock`, label: "Time clock" },
    ...(business.role !== "staff" ? [{ href: `${root}/settings`, label: "Store settings" }, { href: `${root}/billing`, label: "Plan & billing" }] : []),
  ];
  const active = (href: string) => (href === root ? pathname === root : pathname.startsWith(href));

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
      <nav className="mt-6 mb-8 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap ${
              active(t.href) ? "border-indigo-600 text-indigo-600" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <ClockBar businessId={business.id} />
    </>
  );
}
