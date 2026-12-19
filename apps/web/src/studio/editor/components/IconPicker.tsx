/**
 * Choosing one of the built-in line icons: search by name or meaning, or browse a group, then click one. Used by the
 * Icon block, buttons and lists.
 */
import { useMemo, useState } from "react";
import { ICON_GROUPS, iconLabel, searchIcons } from "@kiki-studio/schema";
import { IconSvg } from "@kiki-studio/renderer";

export function IconPicker({ value, onChange, autoFocus }: { value: string | undefined; onChange: (name: string) => void; autoFocus?: boolean }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const found = useMemo(() => searchIcons(query).filter((i) => query.trim() || !group || i.group === group), [query, group]);
  return (
    <div className="bs-icon-picker">
      <div className="bs-icon-search">
        <input className="bs-input" type="search" value={query} placeholder="🔍 Find an icon (phone, cake, leaf…)" aria-label="Find an icon"
          autoFocus={autoFocus} onChange={(e) => setQuery(e.target.value)} />
        {!query.trim() && (
          <select className="bs-input" value={group} aria-label="Icon group" onChange={(e) => setGroup(e.target.value)}>
            <option value="">All icons</option>
            {ICON_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        )}
      </div>
      <div className="bs-icon-grid" role="radiogroup" aria-label="Icons">
        {found.map((i) => (
          <button key={i.name} type="button" role="radio" aria-checked={i.name === value} className={i.name === value ? "is-on" : undefined}
            title={iconLabel(i.name)} aria-label={iconLabel(i.name)} onClick={() => onChange(i.name)}>
            <IconSvg name={i.name} size={20} />
          </button>
        ))}
        {!found.length && <p className="bs-hint">No icon matches "{query.trim()}". Try a simpler word, like "food" or "phone".</p>}
      </div>
    </div>
  );
}
