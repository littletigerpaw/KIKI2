/**
 * The Icon block's settings: pick an icon (search by name or meaning, or browse by group), its size, thin or bold
 * lines, plain or on a circle or rounded square, what it means for screen readers, and an optional link. Its color
 * is the block's text color in Style (blank = the site's main color).
 */
import { iconLabel, type DesignNode } from "@kiki-studio/schema";
import { IconPicker } from "./IconPicker";
import { useEditor } from "../context";
import { LinkField } from "./LinkField";
import { CheckField, Field, NumberField, SelectField } from "./fields";

type IconNode = Extract<DesignNode, { type: "icon" }>;

export function IconFields({ node }: { node: IconNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<IconNode["props"]>) => setProps(node.id, patch);
  return (
    <>
      <div className="bs-field">
        <span className="bs-field-label">Icon: {iconLabel(p.name)}</span>
        <IconPicker value={p.name} onChange={(name) => set({ name })} />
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
