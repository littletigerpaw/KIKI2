import Link from "next/link";
import { ProductImage } from "@/components/shop/price";
import { money } from "@/lib/money";
import type { PublicTour } from "@/lib/types";
import { dayIn, tripLength } from "@/lib/when";

export function TourCard({ t, base, timeZone }: { t: PublicTour; base: string; timeZone: string }) {
  return (
    <Link href={`${base}/tours/${t.id}`} className="group block overflow-hidden rounded-2xl ring-1 ring-slate-200 transition hover:ring-[var(--store)]">
      <ProductImage src={t.images[0] ?? null} name={t.name} className="aspect-[4/3] w-full transition group-hover:scale-[1.02]" />
      <div className="p-4">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{tripLength(t.duration_minutes)}{t.difficulty ? ` · ${t.difficulty}` : ""}</p>
        <p className="mt-1 font-semibold text-slate-900">{t.name}</p>
        {t.summary && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{t.summary}</p>}
        {t.operator_name && <p className="mt-1 text-xs text-slate-500">Operated by {t.operator_name}</p>}
        <p className="mt-3 flex items-baseline justify-between text-sm">
          <span>
            <span className="text-slate-500">From </span>
            <span className="text-lg font-bold text-slate-900">{money(t.from_price_cents)}</span>
          </span>
          <span className="text-slate-500">{t.next_departure ? `Next: ${dayIn(t.next_departure, timeZone, "short")}` : "No dates yet"}</span>
        </p>
      </div>
    </Link>
  );
}
