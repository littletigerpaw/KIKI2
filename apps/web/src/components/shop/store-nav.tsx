"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { StoreLink } from "@/lib/store-links";

const INLINE = 4; // links shown in the bar on wide screens; the rest go under "More"

/** The store's header: name, the most useful links, a More menu, the main call to action,
 * account and cart, and a full menu on phones. Menus close when the page changes. */
export function StoreNav({ name, logo, home, links, action, account, cart }: {
  name: string; logo?: string | null; home: string; links: StoreLink[]; action: StoreLink | null; account: string; cart?: ReactNode;
}) {
  const pathname = usePathname();
  const [openFor, setOpenFor] = useState<{ menu: "more" | "mobile"; at: string } | null>(null);
  const open = openFor && openFor.at === pathname ? openFor.menu : null;
  const toggle = (menu: "more" | "mobile") => setOpenFor(open === menu ? null : { menu, at: pathname });
  const close = () => setOpenFor(null);

  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const inline = links.slice(0, INLINE);
  const more = links.slice(INLINE);
  const moreActive = more.some((l) => active(l.href));
  const linkClass = (href: string) =>
    `rounded-md px-2.5 py-1.5 text-sm transition ${active(href) ? "bg-slate-100 font-semibold text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/90 backdrop-blur print:hidden" onKeyDown={(e) => e.key === "Escape" && close()}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <Link href={home} className="mr-3 flex min-w-0 items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo && <img src={logo} alt="" className="h-9 w-auto max-w-28 shrink-0 object-contain" />}
          <span className="truncate">{name}</span>
        </Link>

        <nav aria-label="Store" className="hidden items-center gap-0.5 md:flex">
          {inline.map((l) => <Link key={l.href} href={l.href} className={linkClass(l.href)} aria-current={active(l.href) ? "page" : undefined}>{l.label}</Link>)}
          {more.length > 0 && (
            <div className="relative">
              <button onClick={() => toggle("more")} aria-expanded={open === "more"} aria-haspopup="menu"
                className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm ${moreActive || open === "more" ? "bg-slate-100 font-semibold text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
                More <span className={`text-[10px] transition ${open === "more" ? "rotate-180" : ""}`}>▼</span>
              </button>
              {open === "more" && (
                <>
                  <button aria-label="Close menu" className="fixed inset-0 z-10 cursor-default" onClick={close} />
                  <div role="menu" className="absolute left-0 z-20 mt-2 w-52 rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-slate-200">
                    {more.map((l) => (
                      <Link key={l.href} role="menuitem" href={l.href} onClick={close}
                        className={`block rounded-lg px-3 py-2 text-sm ${active(l.href) ? "bg-slate-100 font-semibold text-slate-900" : "text-slate-700 hover:bg-slate-50"}`}>
                        {l.label}
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {action && !active(action.href) && (
            <Link href={action.href} className="hidden rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-90 sm:block">{action.label}</Link>
          )}
          <Link href={account} className={`hidden md:block ${linkClass(account)}`}>Account</Link>
          {cart}
          <button onClick={() => toggle("mobile")} aria-expanded={open === "mobile"} aria-label={open === "mobile" ? "Close menu" : "Open menu"}
            className="flex size-10 items-center justify-center rounded-lg text-xl text-slate-700 hover:bg-slate-100 md:hidden">
            {open === "mobile" ? "✕" : "☰"}
          </button>
        </div>
      </div>

      {open === "mobile" && (
        <nav aria-label="Store menu" className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-slate-100 bg-white px-4 pt-2 pb-6 md:hidden">
          {action && (
            <Link href={action.href} onClick={close} className="mt-2 mb-3 block rounded-xl bg-[var(--store)] px-4 py-3 text-center font-semibold text-white">{action.label}</Link>
          )}
          <ul className="divide-y divide-slate-100">
            {[{ label: "Home", href: home }, ...links, { label: "Account", href: account }].map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={close} className={`flex items-center justify-between py-3 text-base ${active(l.href) && l.href !== home ? "font-semibold text-[var(--store)]" : "text-slate-800"}`}>
                  {l.label}<span className="text-slate-300">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
