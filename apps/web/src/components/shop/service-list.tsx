import Link from "next/link";
import { money } from "@/lib/money";
import type { PublicService } from "@/lib/types";
import { duration } from "@/lib/when";

export function ServiceList({ services, base }: { services: PublicService[]; base: string }) {
  if (services.length === 0) return <p className="py-12 text-center text-slate-500">Booking opens soon.</p>;
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {services.map((s) => (
        <li key={s.id}>
          <Link href={`${base}/book/${s.id}`} className="flex h-full flex-col rounded-xl p-5 ring-1 ring-slate-200 transition hover:ring-[var(--store)]">
            <span className="flex items-start justify-between gap-4">
              <span className="font-semibold text-slate-900">{s.name}</span>
              <span className="shrink-0 font-semibold text-slate-900">{s.price_cents ? money(s.price_cents) : "Free"}</span>
            </span>
            <span className="mt-1 text-sm text-slate-500">
              {duration(s.duration_minutes)}
              {s.capacity > 1 && ` · up to ${s.capacity} people`}
              {s.price_cents > 0 && s.capacity > 1 && " · per person"}
            </span>
            {s.description && <span className="mt-3 line-clamp-3 text-sm text-slate-600">{s.description}</span>}
            <span className="mt-auto pt-4 text-sm font-semibold text-[var(--store)]">Book →</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
