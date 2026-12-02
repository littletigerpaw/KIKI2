"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { StoreContext } from "@/components/store-shell";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { money } from "@/lib/money";
import { setCustomerEmail, useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Customer, Order, PublicBusiness } from "@/lib/types";

// A shopper's account at this one store: sign in, create an account, see their details and orders.
export function CustomerAccount({ business, host, base }: StoreContext) {
  const email = useCustomerEmail(host);
  const [customer, setCustomer] = useState<Customer>();
  const [orders, setOrders] = useState<Order[]>();

  useEffect(() => {
    if (!email) return;
    shopApi<Customer>(host, "/account", { customer: email }).then(setCustomer, () => setCustomerEmail(host, null));
    if (business.sells_online) shopApi<Order[]>(host, "/orders", { customer: email }).then(setOrders, () => setOrders([]));
  }, [email, host, business.sells_online]);

  if (email === undefined) return <Loading />;
  if (!email) return <AccountForm business={business} host={host} onDone={setCustomer} />;
  if (!customer) return <Loading />;

  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-bold text-slate-900">Hi, {customer.display_name.split(" ")[0]}</h1>
      <p className="mt-1 text-slate-500">Your account at {business.name}</p>
      <dl className="mt-8 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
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
      {business.sells_online && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-slate-900">Your orders</h2>
          {!orders ? (
            <Loading />
          ) : orders.length === 0 ? (
            <p className="mt-3 rounded-xl bg-slate-50 px-5 py-6 text-center text-sm text-slate-500">
              No orders yet.{" "}
              <Link href={`${base}/products`} className="font-semibold text-[var(--store)]">
                Start shopping
              </Link>
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
              {orders.map((o) => (
                <li key={o.id} className="px-5 py-4 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-semibold text-slate-900">Order #{o.number}</span>
                    <OrderStatus status={o.status} />
                  </div>
                  <p className="mt-1 text-slate-500">
                    {new Date(o.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })} ·{" "}
                    {o.items.map((i) => `${i.name}${i.variant_label ? ` (${i.variant_label})` : ""} × ${i.quantity}`).join(", ")} · {money(o.total_cents)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <button
        onClick={() => {
          setCustomer(undefined);
          setOrders(undefined);
          setCustomerEmail(host, null);
        }}
        className="mt-6 text-sm font-semibold text-slate-600 hover:text-slate-900"
      >
        Sign out
      </button>
    </div>
  );
}

function OrderStatus({ status }: { status: Order["status"] }) {
  const look = {
    paid: ["Being prepared", "bg-amber-50 text-amber-700"],
    fulfilled: ["Shipped", "bg-green-50 text-green-700"],
    cancelled: ["Cancelled", "bg-slate-100 text-slate-500"],
  }[status];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look[1]}`}>{look[0]}</span>;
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
        ? await shopApi<Customer>(host, "/account", { customer: address, method: "POST", body: JSON.stringify({ display_name: name }) })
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
