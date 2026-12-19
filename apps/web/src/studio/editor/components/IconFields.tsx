/**
 * The Icon block's settings: pick an icon (search by name or meaning, or browse by group), its size, thin or bold
 * lines, plain or on a circle or rounded square, what it means for screen readers, and an optional link. Its color
 * is the block's text color in Style (blank = the site's main color).
 */
import { useMemo, useState } from "react";
import { ICON_GROUPS, iconLabel, searchIcons, type DesignNode } from "@kiki-studio/schema";
import { IconSvg } from "@kiki-studio/renderer";
import { useEditor } from "../context";
import { LinkField } from "./LinkField";
import { CheckField, Field, NumberField, SelectField } from "./fields";

type IconNode = Extract<DesignNode, { type: "icon" }>;

export function IconFields({ node }: { node: IconNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<IconNode["props"]>) => setProps(node.id, patch);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string>("");
  const found = useMemo(() => searchIcons(query).filter((i) => query.trim() || !group || i.group === group), [query, group]);
  return (
    <>
      <Field label={`Icon: ${iconLabel(p.name)}`}>
        <div className="bs-icon-search">
          <input className="bs-input" type="search" value={query} placeholder="🔍 Find an icon (phone, cake, leaf…)" aria-label="Find an icon"
            onChange={(e) => setQuery(e.target.value)} />
          {!query.trim() && (
            <select className="bs-input" value={group} aria-label="Icon group" onChange={(e) => setGroup(e.target.value)}>
              <option value="">All icons</option>
              {ICON_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          )}
        </div>
      </Field>
      <div className="bs-icon-grid" role="radiogroup" aria-label="Icons">
        {found.map((i) => (
          <button key={i.name} type="button" role="radio" aria-checked={i.name === p.name} className={i.name === p.name ? "is-on" : undefined}
            title={iconLabel(i.name)} aria-label={iconLabel(i.name)} onClick={() => set({ name: i.name })}>
            <IconSvg name={i.name} size={20} />
          </button>
        ))}
        {!found.length && <p className="bs-hint">No icon matches "{query.trim()}". Try a simpler word, like "food" or "phone".</p>}
      </div>
      <div className="bs-row">
        <NumberField label="Size (px)" min={12} max={160} step={4} value={p.size} onChange={(v) => set({ size: Math.max(12, Math.min(160, v ?? 40)) })} />
        <SelectField label="Lines" value={p.weight} onChange={(weight) => set({ weight })}
          options={[{ value: "thin", label: "Thin" }, { value: "regular", label: "Regular" }, { value: "bold", label: "Bold" }]} />
      </div>
      <SelectField label="Background" value={p.shape} onChange={(shape) => set({ shape })}
        options={[{ value: "circle", label: "Soft circle" }, { value: "square", label: "Soft rounded square" }, { value: "none", label: "None (just the icon)" }]} />
      <Field label="What it means (for screen readers)">
        <input className="bs-input" value={p.label ?? ""} placeholder="Blank = just decoration" maxLength={120}
          onChange={(e) => set({ label: e.target.value.slice(0, 120) || undefined })} />
      </Field>
      <p className="bs-hint" style={{ marginTop: 0 }}>Leave it blank when words next to the icon already say it (like a card titled "Free delivery").</p>
      <CheckField label="Links somewhere" checked={p.href !== undefined} onChange={(on) => set({ href: on ? "" : undefined })} />
      {p.href !== undefined && <LinkField value={p.href} onChange={(href) => set({ href })} />}
      <p className="bs-hint">Its color is the text color in Style below (blank = the site's main color).</p>
    </>
  );
}
