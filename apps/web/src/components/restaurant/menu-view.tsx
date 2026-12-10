"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { StoreContext } from "@/components/store-shell";
import { ErrorNote, Loading } from "@/components/ui";
import { TAG_LABELS, addToBag, setBagQuantity, useBag } from "@/lib/bag";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import { rememberTable, useTable } from "@/lib/table";
import type { MenuItem, PublicMenu } from "@/lib/types";

export function MenuView({ business, host, base }: StoreContext) {
  const [menu, setMenu] = useState<PublicMenu>();
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState<MenuItem>();
  const bag = useBag(host);
  const scanned = useSearchParams().get("table");
  const table = useTable(host);

  useEffect(() => {
    shopApi<PublicMenu>(host, "/menu").then(setMenu, (e: Error) => setError(e.message));
  }, [host]);

  // Arrived from the QR code on a table: remember which one (for checkout).
  useEffect(() => {
    if (scanned && menu?.ordering.tables?.includes(scanned)) rememberTable(host, scanned);
  }, [host, scanned, menu]);

  if (error) return <div className="mx-auto max-w-xl px-6 py-24"><ErrorNote>{error}</ErrorNote></div>;
  if (!menu) return <Loading />;

  const o = menu.ordering;
  const atTable = !!table && !!o.tables?.includes(table);
  const canOrder = !o.paused && (atTable ? o.open_now : (o.pickup || o.delivery) && (o.open_now || o.later_times.length > 0));
  const prices = new Map(menu.sections.flatMap((s) => s.items).map((i) => [i.id, i]));
  const count = bag?.reduce((n, l) => n + l.quantity, 0) ?? 0;
  const estimate = bag?.reduce((sum, l) => {
    const item = prices.get(l.item_id);
    if (!item) return sum;
    const extra = l.choices.flatMap((c) => c.options.map((name) => item.choices.find((g) => g.name === c.group)?.options.find((x) => x.name === name)?.price_cents ?? 0));
    return sum + (item.price_cents + extra.reduce((a, b) => a + b, 0)) * l.quantity;
  }, 0) ?? 0;

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-6 py-10 lg:grid-cols-[1fr_320px]">
      <div>
        {atTable && (
          <p className="mb-4 rounded-xl bg-[var(--store)] px-4 py-3 font-semibold text-white">🍽️ You&apos;re ordering for table {table}. We&apos;ll bring it over.</p>
        )}
        <h1 className="text-3xl font-bold text-slate-900">Menu</h1>
        <p className="mt-2 text-sm text-slate-600">
          {o.paused
            ? `${business.name} isn't taking online orders right now.`
            : !canOrder
              ? "We're closed for online orders right now."
              : [
                  o.pickup && `Pickup in about ${o.prep_minutes} min`,
                  o.delivery && `Delivery ${o.delivery_fee_cents ? money(o.delivery_fee_cents) : "free"}${o.delivery_area ? ` (${o.delivery_area})` : ""}`,
                  !o.open_now && "order now for later today",
                ]
                  .filter(Boolean)
                  .join(" · ")}
        </p>
        <nav className="sticky top-0 z-10 -mx-6 mt-6 flex gap-2 overflow-x-auto bg-white/95 px-6 py-3 backdrop-blur">
          {menu.sections.map((s) => (
            <a key={s.id} href={`#section-${s.id}`} className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700 hover:bg-slate-200">
              {s.name}
            </a>
          ))}
        </nav>
        {menu.sections.map((s) => (
          <section key={s.id} id={`section-${s.id}`} className="scroll-mt-16 pt-8">
            <h2 className="text-xl font-bold text-slate-900">{s.name}</h2>
            {s.description && <p className="text-sm text-slate-500">{s.description}</p>}
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {s.items.map((item) => (
                <li key={item.id}>
                  <button
                    disabled={item.sold_out || !canOrder}
                    onClick={() => setOpen(item)}
                    className="flex h-full w-full gap-4 rounded-xl p-4 text-left ring-1 ring-slate-200 transition hover:ring-[var(--store)] disabled:cursor-default disabled:hover:ring-slate-200"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-slate-900">{item.name}</span>
                      {item.description && <span className="mt-1 line-clamp-2 block text-sm text-slate-500">{item.description}</span>}
                      <span className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-slate-900">{money(item.price_cents)}</span>
                        {item.sold_out && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">Sold out</span>}
                        {item.tags.map((t) => (
                          <span key={t} className="text-xs text-slate-500">{TAG_LABELS[t]}</span>
                        ))}
                      </span>
                    </span>
                    {item.image_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.image_url} alt="" className={`size-24 shrink-0 rounded-lg object-cover ${item.sold_out ? "opacity-50" : ""}`} />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <aside className="hidden h-fit rounded-xl bg-slate-50 p-5 lg:sticky lg:top-6 lg:block">
        <h2 className="font-semibold text-slate-900">Your order</h2>
        {!bag || bag.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Tap a dish to add it.</p>
        ) : (
          <>
            <ul className="mt-3 space-y-3 text-sm">
              {bag.map((l) => (
                <li key={l.key} className="flex items-start gap-2">
                  <span className="flex-1">
                    <span className="font-medium text-slate-900">{l.name}</span>
                    {l.choices.flatMap((c) => c.options).length > 0 && (
                      <span className="block text-xs text-slate-500">{l.choices.flatMap((c) => c.options).join(", ")}</span>
                    )}
                    {l.notes && <span className="block text-xs text-slate-500">“{l.notes}”</span>}
                  </span>
                  <span className="flex items-center gap-1">
                    <button aria-label="Fewer" onClick={() => setBagQuantity(host, l.key, l.quantity - 1)} className="size-6 rounded ring-1 ring-slate-300">−</button>
                    <span className="w-5 text-center">{l.quantity}</span>
                    <button aria-label="More" onClick={() => setBagQuantity(host, l.key, l.quantity + 1)} className="size-6 rounded ring-1 ring-slate-300">+</button>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex justify-between border-t border-slate-200 pt-3 text-sm font-semibold">
              <span>Subtotal</span>
              <span>{money(estimate)}</span>
            </p>
          </>
        )}
        {count > 0 && canOrder && (
          <Link href={`${base}/menu/checkout`} className="mt-4 block rounded-lg bg-[var(--store)] py-3 text-center font-semibold text-white hover:opacity-90">
            Checkout
          </Link>
        )}
      </aside>

      {count > 0 && canOrder && (
        <Link
          href={`${base}/menu/checkout`}
          className="fixed inset-x-4 bottom-4 z-20 flex justify-between rounded-xl bg-[var(--store)] px-5 py-4 font-semibold text-white shadow-lg lg:hidden"
        >
          <span>View order ({count})</span>
          <span>{money(estimate)}</span>
        </Link>
      )}

      {open && <ItemDialog item={open} onClose={() => setOpen(undefined)} onAdd={(line) => {
        addToBag(host, line);
        setOpen(undefined);
      }} />}
    </div>
  );
}

function ItemDialog({
  item,
  onClose,
  onAdd,
}: {
  item: MenuItem;
  onClose: () => void;
  onAdd: (line: { item_id: string; name: string; quantity: number; choices: { group: string; options: string[] }[]; notes: string | null }) => void;
}) {
  // Required single choices start on their first option.
  const [picked, setPicked] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(item.choices.map((g) => [g.name, g.min === 1 && g.max === 1 ? [g.options[0].name] : []])),
  );
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");

  const extra = item.choices.reduce(
    (sum, g) => sum + (picked[g.name] ?? []).reduce((s, name) => s + (g.options.find((o) => o.name === name)?.price_cents ?? 0), 0),
    0,
  );
  const missing = item.choices.find((g) => (picked[g.name]?.length ?? 0) < g.min);

  function toggle(group: string, option: string, single: boolean, max: number) {
    const current = picked[group] ?? [];
    let next: string[];
    if (single) next = [option];
    else if (current.includes(option)) next = current.filter((o) => o !== option);
    else if (current.length >= max) return;
    else next = [...current, option];
    setPicked({ ...picked, [group]: next });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-label={item.name} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        {item.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.image_url} alt="" className="h-52 w-full object-cover" />
        )}
        <div className="space-y-5 p-6">
          <div>
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-xl font-bold text-slate-900">{item.name}</h2>
              <button onClick={onClose} aria-label="Close" className="text-xl text-slate-400 hover:text-slate-700">✕</button>
            </div>
            {item.description && <p className="mt-1 text-sm text-slate-600">{item.description}</p>}
          </div>
          {item.choices.map((g) => {
            const single = g.max === 1;
            return (
              <fieldset key={g.name}>
                <legend className="flex w-full items-center justify-between text-sm font-semibold text-slate-900">
                  {g.name}
                  <span className="text-xs font-normal text-slate-500">
                    {g.min > 0 ? (g.min === g.max ? `Choose ${g.min}` : `Choose ${g.min}–${g.max}`) : g.max > 1 ? `Optional, up to ${g.max}` : "Optional"}
                  </span>
                </legend>
                <div className="mt-2 space-y-1">
                  {g.options.map((o) => {
                    const on = picked[g.name]?.includes(o.name) ?? false;
                    return (
                      <label key={o.name} className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm ring-1 ${on ? "ring-2 ring-[var(--store)]" : "ring-slate-200"}`}>
                        <input
                          type={single ? "radio" : "checkbox"}
                          name={g.name}
                          checked={on}
                          onChange={() => (single && !g.min && on ? setPicked({ ...picked, [g.name]: [] }) : toggle(g.name, o.name, single, g.max))}
                        />
                        <span className="flex-1">{o.name}</span>
                        {o.price_cents > 0 && <span className="text-slate-500">+{money(o.price_cents)}</span>}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
          <label className="block text-sm font-semibold text-slate-900">
            Special requests
            <input maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. no onions" className="mt-2 block w-full rounded-lg border-0 px-3 py-2 text-sm font-normal ring-1 ring-slate-300" />
          </label>
          <div className="flex gap-3">
            <div className="flex items-center rounded-lg ring-1 ring-slate-300">
              <button aria-label="Fewer" onClick={() => setQuantity(Math.max(1, quantity - 1))} className="size-11 text-lg">−</button>
              <span className="w-6 text-center font-semibold">{quantity}</span>
              <button aria-label="More" onClick={() => setQuantity(Math.min(50, quantity + 1))} className="size-11 text-lg">+</button>
            </div>
            <button
              disabled={!!missing}
              onClick={() =>
                onAdd({
                  item_id: item.id,
                  name: item.name,
                  quantity,
                  choices: item.choices.map((g) => ({ group: g.name, options: picked[g.name] ?? [] })).filter((c) => c.options.length),
                  notes: notes.trim() || null,
                })
              }
              className="flex-1 rounded-lg bg-[var(--store)] px-4 font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {missing ? `Choose ${missing.name}` : `Add ${quantity} · ${money((item.price_cents + extra) * quantity)}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
