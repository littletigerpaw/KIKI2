import { useState } from "react";
import { FONT_OPTIONS, fontsHref, type FontGroup } from "@kiki-studio/schema";

const GROUPS: FontGroup[] = ["Clean", "Classic", "Display", "Handwritten", "Monospace", "Built in"];

// One small style sheet with just the letters of every font's name, so each name shows in its own font.
const PREVIEW_TEXT = [...new Set(FONT_OPTIONS.map((f) => f.label).join("") + "Aa")].join("");
const PREVIEW_HREF = fontsHref(FONT_OPTIONS.map((f) => f.value), PREVIEW_TEXT);

/** Picks a font from KIKI Studio's list, showing each one in its own lettering. */
export function FontField({ label, value, onChange, defaultLabel }: {
  label: string;
  value: string | undefined;
  onChange: (font: string | undefined) => void;
  /** Offers "use the default" (blank) with this name, e.g. "Same as main font". */
  defaultLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = FONT_OPTIONS.find((f) => f.value === value);
  const name = value ? current?.label ?? "Custom" : defaultLabel ?? "Default";
  const pick = (font: string | undefined) => {
    onChange(font);
    setOpen(false);
  };
  return (
    <div className="bs-field">
      <span className="bs-field-label">{label}</span>
      {PREVIEW_HREF && <link rel="stylesheet" href={PREVIEW_HREF} precedence="ks-font-preview" />}
      <button type="button" className="bs-input bs-font-current" aria-expanded={open} onClick={() => setOpen(!open)}
        style={{ fontFamily: value || undefined }}>
        <span>{name}</span><span aria-hidden>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="bs-font-list" role="listbox" aria-label={label}>
          {defaultLabel && (
            <button type="button" role="option" aria-selected={!value} className={!value ? "is-on" : ""} onClick={() => pick(undefined)}>{defaultLabel}</button>
          )}
          {GROUPS.map((group) => (
            <div key={group}>
              <div className="bs-font-group">{group}</div>
              {FONT_OPTIONS.filter((f) => f.group === group).map((f) => (
                <button key={f.value} type="button" role="option" aria-selected={f.value === value} className={f.value === value ? "is-on" : ""}
                  style={{ fontFamily: f.value }} onClick={() => pick(f.value)}>
                  {f.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
