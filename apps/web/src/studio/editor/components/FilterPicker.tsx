/**
 * A photo's filter: a strip of small previews of the photo itself in each look (Original, B&W, Warm…), and
 * "Color when pointed at" for a filter that fades away on hover.
 */
import { IMAGE_FILTERS } from "@kiki-studio/schema";
import { FILTER_VALUES } from "@kiki-studio/renderer";
import { CheckField } from "./fields";

type Filter = (typeof IMAGE_FILTERS)[number];
const NAMES: Record<Filter, string> = { bw: "Black & white", sepia: "Sepia", warm: "Warm", cool: "Cool", vivid: "Vivid", soft: "Soft", dramatic: "Dramatic", fade: "Faded" };

export function FilterPicker({ src, filter, colorOnHover, onChange }: {
  src: string; filter: Filter | undefined; colorOnHover: boolean | undefined; onChange: (patch: { filter?: Filter; colorOnHover?: boolean }) => void;
}) {
  const choices: [Filter | undefined, string][] = [[undefined, "Original"], ...IMAGE_FILTERS.map((f) => [f, NAMES[f]] as [Filter, string])];
  return (
    <div className="bs-field">
      <span className="bs-field-label">Filter</span>
      <div className="bs-filters" role="radiogroup" aria-label="Photo filter">
        {choices.map(([f, name]) => (
          <button key={name} type="button" role="radio" aria-checked={filter === f} className={filter === f ? "is-on" : undefined} title={name}
            onClick={() => onChange({ filter: f, colorOnHover: f ? colorOnHover : undefined })}>
            {src ? <img src={src} alt="" draggable={false} style={{ filter: f ? FILTER_VALUES[f] : undefined }} /> : <span className="bs-filter-blank" style={{ filter: f ? FILTER_VALUES[f] : undefined }} />}
            <small>{name}</small>
          </button>
        ))}
      </div>
      {filter && <CheckField label="Real colors when pointed at (on computers)" checked={!!colorOnHover} onChange={(on) => onChange({ filter, colorOnHover: on || undefined })} />}
    </div>
  );
}
