import Link from "next/link";
import { ProductImage } from "@/components/shop/price";
import type { PublicProperty } from "@/lib/types";
import { facts, price } from "./format";
import { SaveButton } from "./save-button";

export function PropertyCard({ p, host, base }: { p: PublicProperty; host: string; base: string }) {
  return (
    <Link href={`${base}/listings/${p.id}`} className="group block overflow-hidden rounded-2xl ring-1 ring-slate-200 transition hover:ring-[var(--store)]">
      <div className="relative">
        <ProductImage src={p.images[0] ?? null} name={p.title} className="aspect-[4/3] w-full transition group-hover:scale-[1.02]" />
        <span className="absolute top-3 left-3 flex gap-1.5">
          <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
            {p.listing_type === "rent" ? "For rent" : "For sale"}
          </span>
          {p.status === "pending" && <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-semibold text-white">Pending</span>}
        </span>
        <span className="absolute top-3 right-3">
          <SaveButton host={host} base={base} propertyId={p.id} />
        </span>
      </div>
      <div className="p-4">
        <p className="text-xl font-bold text-slate-900">{price(p)}</p>
        <p className="mt-0.5 text-sm text-slate-600">{facts(p)}</p>
        <p className="mt-1 truncate text-sm text-slate-500">
          {p.address.line1 ? `${p.address.line1}, ` : ""}
          {p.address.city}
          {p.address.region ? `, ${p.address.region}` : ""}
        </p>
      </div>
    </Link>
  );
}
