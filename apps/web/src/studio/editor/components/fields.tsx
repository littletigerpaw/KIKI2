import type { ReactNode } from "react";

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
  return (
    <Field label={props.label}>
      <div className="bs-color">
        {/* Color pickers only understand #rrggbb, so values like "transparent" show as black until changed */}
        <input
          type="color"
          value={props.value && /^#[0-9a-f]{6}$/i.test(props.value) ? props.value : "#000000"}
          onChange={(e) => props.onChange(e.target.value)}
        />
        <span className="bs-color-value">{props.value ?? "default"}</span>
        {props.value && (
          <button type="button" className="bs-link" onClick={() => props.onChange(undefined)}>
            reset
          </button>
        )}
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
