import type { ReactNode } from "react";
import { isSwatchRef, resolveColor, siteSwatches } from "@kiki-studio/schema";
import { useEditor } from "../context";

/** Small, reusable form controls used by the Inspector. */

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="bs-field">
      <span className="bs-field-label">{label}</span>
      {children}
    </label>
  );
}

export function TextField(props: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean }) {
  return (
    <Field label={props.label}>
      {props.multiline ? (
        <textarea className="bs-input" rows={4} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
      ) : (
        <input className="bs-input" value={props.value} onChange={(e) => props.onChange(e.target.value)} />
      )}
    </Field>
  );
}

export function NumberField(props: {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}) {
  return (
    <Field label={props.label}>
      <input
        className="bs-input"
        type="number"
        min={props.min}
        max={props.max}
        step={props.step}
        placeholder={props.placeholder ?? "auto"}
        value={props.value ?? ""}
        onChange={(e) => props.onChange(e.target.value === "" ? undefined : Number(e.target.value))}
      />
    </Field>
  );
}

export function ColorField(props: { label: string; value: string | undefined; onChange: (v: string | undefined) => void }) {
  const doc = useEditor((s) => s.doc);
  const swatches = siteSwatches(doc);
  const linked = isSwatchRef(props.value) ? swatches.find((s) => `$${s.id}` === props.value) : undefined;
  const shown = resolveColor(doc, props.value);
  return (
    <Field label={props.label}>
      <div className="bs-color">
        {/* Color pickers only understand #rrggbb, so values like "transparent" show as black until changed */}
        <input
          type="color"
          value={shown && /^#[0-9a-f]{6}$/i.test(shown) ? shown : "#000000"}
          onChange={(e) => props.onChange(e.target.value)}
          title="A color just for this (not linked to a site color)"
        />
        <span className="bs-color-value">{linked ? `● ${linked.name}` : isSwatchRef(props.value) ? "missing site color" : props.value ?? "default"}</span>
        {props.value && (
          <button type="button" className="bs-link" onClick={() => props.onChange(undefined)}>
            reset
          </button>
        )}
      </div>
      <div className="bs-swatches" role="group" aria-label={`${props.label}: site colors`}>
        {swatches.map((s) => (
          <button key={s.id} type="button" className={`bs-swatch${props.value === `$${s.id}` ? " is-active" : ""}`} style={{ background: s.value }}
            title={`${s.name} (site color: change it once, everywhere)`} aria-label={s.name} aria-pressed={props.value === `$${s.id}`}
            onClick={(e) => { e.preventDefault(); props.onChange(`$${s.id}`); }} />
        ))}
      </div>
    </Field>
  );
}

export function SelectField<T extends string | number>(props: {
  label: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  allowDefault?: boolean;
}) {
  return (
    <Field label={props.label}>
      <select
        className="bs-input"
        value={props.value === undefined ? "" : String(props.value)}
        onChange={(e) => {
          const match = props.options.find((o) => String(o.value) === e.target.value);
          if (match) props.onChange(match.value);
        }}
      >
        {props.allowDefault && <option value="">default</option>}
        {props.options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function CheckField(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="bs-check">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      {props.label}
    </label>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bs-section">
      <h3 className="bs-section-title">{title}</h3>
      {children}
    </section>
  );
}

/**
 * A clickable card holding a live preview (galleries). Not a <button>: previews contain buttons and links
 * themselves, and buttons can't hold those. Works like one: Tab to it, Enter or Space picks it.
 */
export function CardButton({ className, onClick, children, label }: { className: string; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <div role="button" tabIndex={0} className={className} aria-label={label} onClick={onClick}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } }}>
      {children}
    </div>
  );
}
