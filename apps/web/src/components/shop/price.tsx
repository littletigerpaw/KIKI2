import { money } from "@/lib/money";

export function Price({ cents, saleCents, large }: { cents: number; saleCents?: number | null; large?: boolean }) {
  const size = large ? "text-2xl" : "text-sm";
  if (saleCents == null) return <span className={`${size} font-semibold text-slate-900`}>{money(cents)}</span>;
  return (
    <span className="flex items-baseline gap-2">
      <span className={`${size} font-semibold text-red-600`}>{money(saleCents)}</span>
      <span className={`${large ? "text-base" : "text-xs"} text-slate-400 line-through`}>{money(cents)}</span>
    </span>
  );
}

export function ProductImage({ src, name, className = "" }: { src: string | null; name: string; className?: string }) {
  if (!src) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 text-4xl font-semibold text-slate-300 ${className}`}>
        {name.slice(0, 1).toUpperCase()}
      </div>
    );
  }
  // Store owners paste image links from anywhere, so these aren't optimized through next/image yet.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={name} className={`object-cover ${className}`} />;
}
