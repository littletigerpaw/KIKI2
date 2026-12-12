"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { MyBookings } from "@/components/shop/my-bookings";
import { MyFoodOrders } from "@/components/shop/my-food-orders";
import { MyHomes } from "@/components/listings/my-homes";
import { MyMemberships } from "@/components/memberships/member-card";
import { MyTickets } from "@/components/tours/my-tickets";
import { OrderTracker } from "@/components/shop/order-tracker";
import type { StoreContext } from "@/components/store-shell";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { setCustomerEmail, useCustomerEmail } from "@/lib/session";
import { MyPacks } from "@/components/packs/store-packs";
import { MyLoyalty } from "@/components/loyalty/my-loyalty";
import { MyProfiles, useProfileConfig } from "@/components/profiles/my-profiles";
import { MyGalleries } from "@/components/galleries/galleries";
import { shopApi } from "@/lib/shop-api";
import type { Customer, Order, PublicBusiness } from "@/lib/types";
import { confirmAction } from "@/lib/dialog";

interface Upcoming { at: string; kind: string; title: string; detail: string; path: string; status: string }
interface Summary { timezone: string; upcoming: Upcoming[]; pack_credits: number }
type Tab = "upcoming" | "orders" | "passes" | "homes" | "profiles" | "photos" | "details";

const KIND_ICON: Record<string, string> = { booking: "📅", ticket: "🎟️", rental: "🔑", food: "🍽️" };

function when(iso: string, timeZone: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-CA", { timeZone });
  const today = new Date().toLocaleDateString("en-CA", { timeZone });
  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", { timeZone });
  const time = d.toLocaleTimeString(undefined, { timeZone, hour: "numeric", minute: "2-digit" });
  const label = day === today ? "Today" : day === tomorrow ? "Tomorrow" : d.toLocaleDateString(undefined, { timeZone, weekday: "short", month: "short", day: "numeric" });
  return { label, time };
}

/** The soonest thing coming up, big, and the next few after it. */
function NextUp({ summary, base, packs }: { summary: Summary; base: string; packs: boolean }) {
  const [next, ...later] = summary.upcoming;
  return (
    <div className="space-y-3">
      {next ? (
        <Link href={`${base}${next.path}`} className="flex items-center gap-5 rounded-2xl bg-[var(--store)] p-6 text-white shadow-sm transition hover:opacity-95">
          <span className="text-4xl" aria-hidden>{KIND_ICON[next.kind] ?? "⭐"}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold tracking-wide uppercase opacity-80">Next up · {when(next.at, summary.timezone).label}</span>
            <span className="mt-0.5 block truncate text-xl font-bold">{next.title}</span>
            <span className="block text-sm opacity-90">{when(next.at, summary.timezone).time} · {next.detail}</span>
          </span>
          <span className="hidden shrink-0 rounded-lg bg-white/20 px-3 py-1.5 text-sm font-semibold sm:block">View →</span>
        </Link>
      ) : (
        <div className="rounded-2xl bg-slate-50 px-6 py-8 text-center ring-1 ring-slate-200">
          <p className="font-medium text-slate-800">Nothing coming up</p>
          <p className="mt-1 text-sm text-slate-500">When you book or buy something, it shows here.</p>
        </div>
      )}
      {(later.length > 0 || (packs && summary.pack_credits > 0)) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {later.slice(0, 3).map((u) => (
            <Link key={`${u.kind}${u.path}${u.at}`} href={`${base}${u.path}`} className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-slate-200 hover:ring-[var(--store)]">
              <span className="text-xl" aria-hidden>{KIND_ICON[u.kind] ?? "⭐"}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-900">{u.title}</span>
                <span className="block text-xs text-slate-500">{when(u.at, summary.timezone).label}, {when(u.at, summary.timezone).time}</span>
              </span>
            </Link>
          ))}
          {packs && summary.pack_credits > 0 && (
            <Link href={`${base}/schedule`} className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200">
              <span className="text-xl" aria-hidden>🎫</span>
              <span>
                <span className="block text-sm font-semibold text-emerald-900">{summary.pack_credits} class {summary.pack_credits === 1 ? "credit" : "credits"} left</span>
                <span className="block text-xs text-emerald-700">Book a class with them →</span>
              </span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

// A shopper's account at this one store: sign in or create an account, then what's next for
// them, their bookings and tickets, orders, memberships and passes, and their details.
export function CustomerAccount({ business, host, base }: StoreContext) {
  const email = useCustomerEmail(host);
  const [customer, setCustomer] = useState<Customer>();
  const [orders, setOrders] = useState<Order[]>();
  const [summary, setSummary] = useState<Summary>();
  const [tab, setTab] = useState<Tab>("upcoming");
  const profileConfig = useProfileConfig(host);

  useEffect(() => {
    if (!email) return;
    shopApi<Customer>(host, "/account", { customer: email }).then(setCustomer, () => setCustomerEmail(host, null));
    shopApi<Summary>(host, "/upcoming", { customer: email }).then(setSummary, () => setSummary({ timezone: business.timezone, upcoming: [], pack_credits: 0 }));
    if (business.sells_online) shopApi<Order[]>(host, "/orders", { customer: email }).then(setOrders, () => setOrders([]));
  }, [email, host, business.sells_online, business.timezone]);

  if (email === undefined) return <Loading />;
  if (!email) return <AccountForm business={business} host={host} onDone={setCustomer} />;
  if (!customer) return <Loading />;

  const tabs: [Tab, string][] = [
    ["upcoming", "Upcoming"],
    ...(business.sells_online || business.takes_orders ? [["orders", "Orders"] as [Tab, string]] : []),
    ...(business.has_memberships || business.has_packs ? [["passes", "Memberships & passes"] as [Tab, string]] : []),
    ...(business.has_listings ? [["homes", "Saved homes"] as [Tab, string]] : []),
    ...(business.has_galleries ? [["photos", "Your photos"] as [Tab, string]] : []),
    ...(profileConfig?.kind ? [["profiles", `Your ${profileConfig.plural!.toLowerCase()}`] as [Tab, string]] : []),
    ["details", "Your details"],
  ];
  const signOut = () => {
    setCustomer(undefined);
    setOrders(undefined);
    setSummary(undefined);
    setCustomerEmail(host, null);
  };

  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <div className="flex items-center gap-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[var(--store)] text-xl font-bold text-white" aria-hidden>
          {customer.display_name.trim().charAt(0).toUpperCase() || "?"}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold text-slate-900">Hi, {customer.display_name.split(" ")[0]}</h1>
          <p className="text-sm text-slate-500">Your account at {business.name}</p>
        </div>
        <button onClick={signOut} className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50">Sign out</button>
      </div>

      <div className="mt-8">{summary ? <NextUp summary={summary} base={base} packs={business.has_packs} /> : <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />}</div>
      {business.has_loyalty && <MyLoyalty host={host} email={email} storeName={business.name} />}

      <div role="tablist" className="mt-10 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-semibold ${tab === key ? "border-[var(--store)] text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="[&>section:first-child]:mt-6">
        {tab === "upcoming" && (
          <>
            {(business.takes_bookings || business.takes_reservations) && (
              <div id="bookings"><MyBookings host={host} base={base} email={email} timeZone={business.timezone} /></div>
            )}
            {(business.has_tours || business.has_events) && <MyTickets host={host} base={base} email={email} timeZone={business.timezone} />}
            {!(business.takes_bookings || business.takes_reservations || business.has_tours || business.has_events) && (
              <p className="mt-6 text-sm text-slate-500">Bookings and tickets you buy here show up in this tab.</p>
            )}
          </>
        )}
        {tab === "orders" && (
          <>
            {business.takes_orders && <MyFoodOrders host={host} base={base} email={email} />}
            {business.sells_online && (
              <section className="mt-6">
                <h2 className="text-lg font-semibold text-slate-900">Online orders</h2>
                {!orders ? (
                  <Loading />
                ) : orders.length === 0 ? (
                  <p className="mt-3 rounded-xl bg-slate-50 px-5 py-6 text-center text-sm text-slate-500">
                    No orders yet.{" "}
                    <Link href={`${base}/products`} className="font-semibold text-[var(--store)]">Start shopping</Link>
                  </p>
                ) : (
                  <div className="mt-3 space-y-4">{orders.map((o) => <OrderTracker key={o.id} order={o} />)}</div>
                )}
              </section>
            )}
          </>
        )}
        {tab === "photos" && <MyGalleries host={host} email={email} base={base} />}
        {tab === "profiles" && profileConfig?.kind && <MyProfiles host={host} email={email} config={profileConfig} />}
        {tab === "passes" && (
          <>
            {business.has_memberships && <MyMemberships host={host} base={base} email={email} />}
            {business.has_packs && <MyPacks host={host} base={base} email={email} />}
          </>
        )}
        {tab === "homes" && <MyHomes host={host} base={base} email={email} />}
        {tab === "details" && (
          <dl className="mt-6 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {[
              ["Name", customer.display_name],
              ["Email", customer.email],
              ["Member since", new Date(customer.created_at).toLocaleDateString(undefined, { dateStyle: "long" })],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 px-5 py-4 text-sm">
                <dt className="text-slate-500">{label}</dt>
                <dd className="font-medium text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {tab === "details" && (
          <button onClick={async () => {
            if (!(await confirmAction(`Delete your account and personal details at ${business.name}? Your name, email and phone are removed from your orders and bookings, and you'll be signed out. This can't be undone.`))) return;
            await shopApi(host, "/account/delete", { method: "POST", customer: email });
            signOut();
          }} className="mt-6 text-sm font-medium text-slate-400 hover:text-rose-600">Delete my account</button>
        )}
      </div>
    </div>
  );
}

function AccountForm({
  business,
  host,
  onDone,
}: {
  business: PublicBusiness;
  host: string;
  onDone: (c: Customer) => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [newsOk, setNewsOk] = useState(false);
  const [error, setError] = useState<string>();
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setNotFound(false);
    const address = email.trim().toLowerCase();
    try {
      const customer = signup
        ? await shopApi<Customer>(host, "/account", { customer: address, method: "POST", body: JSON.stringify({ display_name: name, news_ok: newsOk }) })
        : await shopApi<Customer>(host, "/account", { customer: address });
      onDone(customer);
      setCustomerEmail(host, address);
    } catch (err) {
      if (!signup && err instanceof ApiError && err.status === 404) setNotFound(true);
      else setError((err as Error).message);
      setBusy(false);
    }
  }

  const tab = (value: typeof mode, label: string) => (
    <button
      type="button"
      onClick={() => {
        setMode(value);
        setError(undefined);
        setNotFound(false);
      }}
      className={`rounded-md py-2 ${mode === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex justify-center px-6 py-16">
      <div className="w-full max-w-sm">
        <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm font-semibold">
          {tab("signin", "Sign in")}
          {tab("signup", "Create account")}
        </div>
        <form onSubmit={submit} className="mt-4 rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
          <h1 className="text-2xl font-semibold text-slate-900">
            {signup ? `Join ${business.name}` : `Sign in to ${business.name}`}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {signup ? "Track your orders and bookings in one place." : "Welcome back."}
          </p>
          {signup && (
            <>
              <label className="mt-6 block text-sm font-medium text-slate-700" htmlFor="c-name">
                Your name
              </label>
              <input
                id="c-name"
                required
                maxLength={120}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`mt-2 ${inputClass}`}
              />
            </>
          )}
          <label className={`${signup ? "mt-4" : "mt-6"} block text-sm font-medium text-slate-700`} htmlFor="c-email">
            Email
          </label>
          <input
            id="c-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={`mt-2 ${inputClass}`}
          />
          {signup && (
            <label className="mt-4 flex items-start gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={newsOk} onChange={(e) => setNewsOk(e.target.checked)} className="mt-0.5" />
              Email me news and offers from {business.name}. Unsubscribe anytime.
            </label>
          )}
          {notFound && (
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
              There&apos;s no account for this email at {business.name} yet.{" "}
              <button type="button" onClick={() => setMode("signup")} className="font-semibold underline">
                Create one
              </button>
            </p>
          )}
          <div className="mt-4">
            <ErrorNote>{error}</ErrorNote>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="mt-6 w-full rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            {busy ? "One moment…" : signup ? "Create account" : "Sign in"}
          </button>
          <p className="mt-4 text-xs text-slate-400">Development sign-in: no password needed yet.</p>
        </form>
      </div>
    </div>
  );
}
