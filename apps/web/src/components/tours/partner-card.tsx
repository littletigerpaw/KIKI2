import { ProductImage } from "@/components/shop/price";
import { OverlayBookButton } from "@/components/tours/overlay-book-button";
import { money } from "@/lib/money";
import { partnerBookUrl } from "@/lib/store";
import type { PublicPartnerTour } from "@/lib/types";
import { tripLength } from "@/lib/when";

/** Another operator's tour: booking happens on the partner's site, credited to this agency. */
export function PartnerCard({ t, host }: { t: PublicPartnerTour; host: string }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl ring-1 ring-slate-200">
      <ProductImage src={t.image_url} name={t.name} className="aspect-[4/3] w-full" />
      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {[t.duration_minutes ? tripLength(t.duration_minutes) : null, t.location].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-1 font-semibold text-slate-900">{t.name}</p>
        {t.summary && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{t.summary}</p>}
        <p className="mt-2 text-xs text-slate-500">Operated by {t.operator_name}</p>
        <div className="mt-auto flex items-center justify-between gap-3 pt-4">
          <span className="text-sm">
            {t.price_from_cents != null && (
              <>
                <span className="text-slate-500">From </span>
                <span className="text-lg font-bold text-slate-900">{money(t.price_from_cents)}</span>
              </>
            )}
          </span>
          {t.lightframe_url ? (
            <OverlayBookButton host={host} partnerId={t.id} href={t.lightframe_url} />
          ) : (
            <a href={partnerBookUrl(host, t.id)} target="_blank" rel="noopener" className="rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
              Book ↗
            </a>
          )}
        </div>
        <p className="mt-2 text-[11px] text-slate-400">Booked securely on {t.provider_name === "Partner" ? "the operator's site" : t.provider_name}</p>
      </div>
    </div>
  );
}
