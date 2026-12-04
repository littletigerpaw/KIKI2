import Link from "next/link";
import { ProductImage } from "@/components/shop/price";
import { money } from "@/lib/money";
import type { PublicEvent } from "@/lib/types";

/** A big date badge, the image, and where/when: the way people scan event listings. */
export function EventCard({ e, base, timeZone }: { e: PublicEvent; base: string; timeZone: string }) {
  const d = e.next_date ? new Date(e.next_date) : null;
  const part = (o: Intl.DateTimeFormatOptions) => (d ? d.toLocaleString("en-US", { timeZone, ...o }) : "");
  return (
    <Link href={`${base}/events/${e.id}`} className="group block overflow-hidden rounded-2xl ring-1 ring-slate-200 transition hover:ring-[var(--store)]">
      <div className="relative">
        <ProductImage src={e.images[0] ?? null} name={e.name} className="aspect-[16/10] w-full transition group-hover:scale-[1.02]" />
        {d && (
          <span className="absolute top-3 left-3 flex w-14 flex-col items-center rounded-xl bg-white py-1.5 shadow">
            <span className="text-[10px] font-bold tracking-wider text-[var(--store)] uppercase">{part({ month: "short" })}</span>
            <span className="text-xl leading-none font-bold text-slate-900">{part({ day: "numeric" })}</span>
          </span>
        )}
      </div>
      <div className="p-4">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {part({ weekday: "short", hour: "numeric", minute: "2-digit" })}
          {e.online ? " · Online" : e.venue_name ? ` · ${e.venue_name}` : ""}
        </p>
        <p className="mt-1 font-semibold text-slate-900">{e.name}</p>
        {e.summary && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{e.summary}</p>}
        <p className="mt-3 text-sm">
          {e.from_price_cents ? <><span className="text-slate-500">From </span><span className="text-lg font-bold text-slate-900">{money(e.from_price_cents)}</span></> : <span className="text-lg font-bold text-slate-900">Free</span>}
        </p>
      </div>
    </Link>
  );
}
