/** Five stars, filled to the rating (halves rounded to the nearest whole star). */
export function Stars({ rating, size = "text-base" }: { rating: number; size?: string }) {
  const full = Math.round(rating);
  return (
    <span className={`${size} tracking-tight`} aria-label={`${rating} out of 5 stars`}>
      <span className="text-amber-400">{"★".repeat(full)}</span>
      <span className="text-slate-300">{"★".repeat(5 - full)}</span>
    </span>
  );
}
