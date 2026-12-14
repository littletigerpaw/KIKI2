"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { BusinessContext, loadBusinessOnce, useBusiness } from "@/components/business-context";
import { ClockBar } from "@/components/clock-bar";
import { Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { INDUSTRY_ICONS } from "@/lib/industries";
import type { BusinessDetail, Workspace } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export function BusinessShell({ children }: { children: ReactNode }) {
  const { businessId } = useParams<{ businessId?: string }>();
  // While leaving a business (signing out, "All businesses"), the address briefly has no id
  // but this layout is still on screen: wait instead of loading "/businesses/undefined".
  if (!businessId) return <Loading />;
  // A fresh start (and a fresh load) whenever you switch business.
  return (
    <Loader key={businessId} businessId={businessId}>
      {children}
    </Loader>
  );
}

function Loader({ businessId, children }: { businessId: string; children: ReactNode }) {
  // Only ever rendered in the browser (see business-shell-lazy.tsx), where the sign-in lives.
  const [loaded] = useState(() => loadBusinessOnce(businessId));
  const [override, setBusiness] = useState<BusinessDetail>();

  return (
    <BusinessContext.Provider value={{ loaded, override, setBusiness }}>
      <Suspense fallback={<Loading />}>
        <Header />
        <Body>{children}</Body>
      </Suspense>
    </BusinessContext.Provider>
  );
}

interface NavItem { href: string; label: string; external?: boolean }
interface NavGroup { title: string | null; items: NavItem[] }

/** The dashboard's menu for the chosen workspace. Only the tools a business uses appear. */
export function useNav(workspace: Workspace): NavGroup[] {
  const { business } = useBusiness();
  const on = (module: string) => business.modules.some((m) => m.module === module && m.enabled);
  const manager = business.role === "owner" || business.role === "admin";
  const root = `/dashboard/${business.id}`;
  const shared: NavGroup[] = [
    { title: "Team", items: [{ href: `${root}/timeclock`, label: "Time clock" }] },
    { title: "Business", items: manager ? [{ href: `${root}/reports`, label: "Reports" }, { href: `/dashboard/books/${business.id}`, label: "Books & tax" }, { href: `${root}/storage`, label: "Storage & cleanup" }, { href: `${root}/settings`, label: "Store settings" }, { href: `${root}/security`, label: "Security" }, { href: `${root}/billing`, label: "Plan & billing" }] : [] },
    { title: "Help", items: [{ href: `${root}/help`, label: "Help & support" }] },
  ];
  if (workspace === "in_store") {
    return [
      { title: null, items: [{ href: root, label: "Overview" }] },
      {
        title: "In store",
        items: [
          { href: `/register/${business.id}`, label: "Open Register ↗", external: true },
          { href: `${root}/in-person`, label: "In-person sales" },
          ...(on("products") ? [{ href: `${root}/products`, label: "Products" }] : []),
          ...(on("gift_cards") ? [{ href: `${root}/gift-cards`, label: "Gift cards" }] : []),
          ...(on("packs") ? [{ href: `${root}/packs`, label: "Class packs" }] : []),
          ...(manager ? [{ href: `${root}/devices`, label: "Card readers & screens" }] : []),
        ],
      },
      {
        title: "Today at the counter",
        items: [
          ...(on("bookings") || on("reservations") ? [{ href: `${root}/bookings`, label: on("bookings") ? "Bookings" : "Reservations" }] : []),
          ...(on("menu") ? [{ href: `${root}/kitchen`, label: "Kitchen" }] : []),
          ...(on("events") ? [{ href: `${root}/door`, label: "Door" }] : []),
          ...(on("rentals") ? [{ href: `${root}/rentals`, label: "Rentals" }] : []),
          ...(on("waitlist") ? [{ href: `${root}/waitlist`, label: "Waitlists" }] : []),
        ],
      },
      ...shared,
    ].filter((g) => g.items.length);
  }
  return [
    { title: null, items: [{ href: root, label: "Overview" }] },
    {
      title: "Online store",
      items: [
        ...(manager ? [{ href: `/studio/${business.id}`, label: "Design your site ↗", external: true }, { href: `${root}/app`, label: "Your app" }, { href: `${root}/posts`, label: "News & blog" }] : []),
        ...(on("products") ? [{ href: `${root}/products`, label: "Products" }, { href: `${root}/orders`, label: "Online orders" }, { href: `${root}/sales`, label: "Discounts & sales" }] : []),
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
        ...(on("events") ? [{ href: `${root}/door`, label: "Door" }, { href: `${root}/private-events`, label: "Private events" }] : []),
        ...(on("rentals") ? [{ href: `${root}/rentals`, label: "Rentals" }] : []),
        ...(on("galleries") ? [{ href: `${root}/galleries`, label: "Client galleries" }] : []),
        ...(on("requests") ? [{ href: `${root}/design-requests`, label: "Design requests" }] : []),
        ...(on("memberships") ? [{ href: `${root}/memberships`, label: "Memberships" }] : []),
        ...(on("packs") ? [{ href: `${root}/packs`, label: "Class packs" }] : []),
        ...(on("waitlist") ? [{ href: `${root}/waitlist`, label: "Waitlists" }] : []),
        ...(on("waivers") ? [{ href: `${root}/waivers`, label: "Waivers & forms" }] : []),
      ],
    },
    { title: "Real estate", items: on("listings") ? [{ href: `${root}/listings`, label: "Listings" }] : [] },
    {
      title: "Customers",
      items: [
        { href: `${root}/customers`, label: "Customer book" },
        { href: `${root}/messages`, label: "Messages" },
        ...(on("memberships") ? [{ href: `${root}/check-in`, label: "Member check-in" }] : []),
        ...(on("loyalty") ? [{ href: `${root}/loyalty`, label: "Loyalty & rewards" }] : []),
        ...(on("invoices") ? [{ href: `${root}/invoices`, label: "Quotes & invoices" }] : []),
        ...(on("reviews") ? [{ href: `${root}/reviews`, label: "Reviews" }] : []),
        ...(on("reminders") ? [{ href: `${root}/reminders`, label: "Reminders" }] : []),
        ...(manager ? [{ href: `${root}/marketing`, label: "Marketing" }] : []),
      ],
    },
    ...shared,
  ].filter((g) => g.items.length);
}

const WORKSPACES: Record<Workspace, { icon: string; title: string; text: string }> = {
  in_store: { icon: "🏪", title: "In store", text: "KIKI Register, card readers, barcode scanning, in-person sales and the cash drawer." },
  online: { icon: "🌐", title: "Online store", text: "Your website, online orders, bookings, and everything customers do online." },
};

/** After signing in: In store or Online store? (Owners and admins; staff go where they're assigned.) */
function WorkspacePicker({ choices, onChoose, upsell }: { choices: Workspace[]; onChoose: (w: Workspace) => void; upsell: string | null }) {
  return (
    <div className="mx-auto mt-6 max-w-3xl">
      <h2 className="text-center text-xl font-semibold text-slate-900">Where are you working?</h2>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {(["in_store", "online"] as Workspace[]).map((w) => {
          const allowed = choices.includes(w);
          return (
            <button key={w} disabled={!allowed} onClick={() => onChoose(w)}
              className="rounded-2xl bg-white p-6 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-indigo-400 disabled:opacity-60 disabled:hover:ring-slate-200">
              <p className="text-4xl">{WORKSPACES[w].icon}</p>
              <p className="mt-3 text-lg font-semibold text-slate-900">{WORKSPACES[w].title}</p>
              <p className="mt-1 text-sm text-slate-500">{WORKSPACES[w].text}</p>
              {!allowed && upsell && w === "in_store" && <p className="mt-3 text-sm font-medium text-indigo-600">{upsell}</p>}
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-center text-xs text-slate-400">You can switch any time from the menu.</p>
    </div>
  );
}

function Body({ children }: { children: ReactNode }) {
  const { business } = useBusiness();
  const { current, choices, choose } = useWorkspace(business);
  const upsell = !business.in_store && business.role !== "staff" ? "Included with Pro and Premium →" : null;
  const paused = business.status === "suspended" && (
    <div role="alert" className="mt-6 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200">
      <p className="font-semibold">Your store is paused by KIKI, so customers can&apos;t see it or buy right now.</p>
      {business.suspended_reason && <p className="mt-0.5">Why: {business.suspended_reason}</p>}
      <p className="mt-0.5">Your data is safe. Reply to our email and we&apos;ll help you get back online.</p>
    </div>
  );
  const support = business.support_until && <SupportBanner businessId={business.id} until={business.support_until} />;
  if (!current) return <>{support}{paused}<WorkspacePicker choices={choices} onChoose={choose} upsell={upsell} /></>;
  return (
    <>{support}{paused}
    <div className="mt-8 md:grid md:grid-cols-[190px_1fr] md:gap-8 lg:grid-cols-[210px_1fr] lg:gap-10">
      <aside className="md:sticky md:top-6 md:h-fit"><SideNav workspace={current} choices={choices} onChoose={choose} /></aside>
      <div className="min-w-0">{children}</div>
    </div>
    </>
  );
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

function SideNav({ workspace, choices, onChoose }: { workspace: Workspace; choices: Workspace[]; onChoose: (w: Workspace) => void }) {
  const { business } = useBusiness();
  const pathname = usePathname();
  const router = useRouter();
  const groups = useNav(workspace);
  const root = `/dashboard/${business.id}`;
  const active = (href: string) => (href === root ? pathname === root : pathname.startsWith(href));
  return (
    <>
      {choices.length > 1 && (
        <div className="mb-5 flex rounded-lg bg-slate-200/70 p-1 text-sm font-semibold">
          {choices.map((w) => (
            <button key={w} onClick={() => { onChoose(w); router.push(`/dashboard/${business.id}`); }}
              className={`flex-1 rounded-md px-2 py-1.5 ${workspace === w ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>
              {WORKSPACES[w].icon} {w === "in_store" ? "In store" : "Online"}
            </button>
          ))}
        </div>
      )}
      {/* Phones and narrow windows: one dropdown menu with every tool. */}
      <select
        aria-label="Go to"
        className="mb-6 w-full rounded-lg border-0 bg-white px-3 py-2.5 text-sm font-medium shadow-sm ring-1 ring-slate-200 md:hidden"
        value={groups.flatMap((g) => g.items).find((i) => !i.external && active(i.href))?.href ?? root}
        onChange={(e) => router.push(e.target.value)}
      >
        {groups.map((g) => (
          <optgroup key={g.title ?? "top"} label={g.title ?? business.name}>
            {g.items.map((i) => <option key={i.href} value={i.href}>{i.label}</option>)}
          </optgroup>
        ))}
      </select>
      {/* Tablets and up: a grouped sidebar. */}
      <nav className="hidden space-y-5 md:block" aria-label="Dashboard">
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
        {!business.in_store && business.role !== "staff" && (
          <Link href={`/dashboard/${business.id}/billing`} className="block rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700 hover:bg-indigo-100">
            🏪 <span className="font-semibold">Sell in store too</span>: KIKI Register, card readers and scanning come with Pro and Premium.
          </Link>
        )}
      </nav>
    </>
  );
}

/** Shown while a KIKI admin looks at this dashboard in a read-only support view. */
function SupportBanner({ businessId, until }: { businessId: string; until: string }) {
  const router = useRouter();
  async function end() {
    await api(`/admin/businesses/${businessId}/support`, { method: "DELETE" }).catch(() => {});
    router.push("/dashboard/admin");
  }
  const time = new Date(until).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return (
    <div role="status" className="mt-6 flex flex-wrap items-center gap-3 rounded-xl bg-indigo-600 px-4 py-3 text-sm text-white">
      <span className="font-semibold">🔍 KIKI support view</span>
      <span className="opacity-90">You see what the owner sees. Nothing can be changed here. Ends at {time}.</span>
      <button onClick={end} className="ml-auto rounded-lg bg-white/15 px-3 py-1 font-semibold hover:bg-white/25">End and go back</button>
    </div>
  );
}
