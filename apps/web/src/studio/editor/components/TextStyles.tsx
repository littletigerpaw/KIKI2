import { useState } from "react";
import { TEXT_STYLE_KEYS, TEXT_STYLE_LABELS, TYPE_SCALES, safeFont, scaleStyles, textStyles, type TextStyle, type TextStyleKey } from "@kiki-studio/schema";
import { useEditor } from "../context";

const SAMPLE: Record<TextStyleKey, string> = {
  display: "Big idea", h1: "Page headline", h2: "Section title", h3: "Card title", body: "Body text people read.", small: "Small print and captions", label: "Label",
};

/** Text styles in Site style: a type scale in one click, each style's size and look, and tidy up the whole site. */
export function TextStylesSection() {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const tidy = useEditor((s) => s.tidyTypography);
  const showDialog = useEditor((s) => s.showDialog);
  const [open, setOpen] = useState<TextStyleKey | null>(null);
  const styles = textStyles(doc);
  const used = Object.values(doc.nodes).reduce<Record<string, number>>((acc, n) => {
    if (n.style.textStyle) acc[n.style.textStyle] = (acc[n.style.textStyle] ?? 0) + 1;
    return acc;
  }, {});
  const set = (k: TextStyleKey, patch: Partial<TextStyle>) =>
    commit((d) => ({ ...d, theme: { ...d.theme, textStyles: { ...(d.theme.textStyles ?? {}), [k]: { ...(d.theme.textStyles?.[k] ?? {}), ...patch } } } }), `textstyle:${k}:${Object.keys(patch).join()}`);
  const useScale = (base: number, ratio: number) => commit((d) => ({ ...d, theme: { ...d.theme, textStyles: scaleStyles(base, ratio) } }));
  const current = TYPE_SCALES.find((t) => JSON.stringify(scaleStyles(t.base, t.ratio)) === JSON.stringify(styles));
  const font = (k: TextStyleKey) => safeFont(["display", "h1", "h2", "h3"].includes(k) ? doc.theme.headingFont ?? doc.theme.fontFamily : doc.theme.fontFamily);

  return (
    <div className="bs-pairs">
      <div className="bs-chips">
        {TYPE_SCALES.map((t) => (
          <button key={t.id} type="button" className={`bs-chip${current?.id === t.id ? " is-active" : ""}`} title={t.description} onClick={() => useScale(t.base, t.ratio)}>{t.name}</button>
        ))}
      </div>
      {TEXT_STYLE_KEYS.map((k) => {
        const t = styles[k];
        return (
          <div key={k} className="bs-tstyle">
            <button type="button" className="bs-tstyle-head" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
              <span className="bs-tstyle-sample" style={{ fontFamily: font(k), fontSize: Math.min(t.fontSize, 34), fontWeight: t.fontWeight, letterSpacing: `${t.letterSpacing}em`, textTransform: t.uppercase ? "uppercase" : undefined }}>{SAMPLE[k]}</span>
              <span className="bs-tstyle-meta">{TEXT_STYLE_LABELS[k]} · {t.fontSize}px{used[k] ? ` · ${used[k]} use${used[k] === 1 ? "" : "s"}` : ""}</span>
            </button>
            {open === k && (
              <div className="bs-tstyle-edit">
                <label>Size <input type="number" className="bs-input" min={8} max={200} value={t.fontSize} onChange={(e) => set(k, { fontSize: Math.max(8, Math.min(200, Number(e.target.value) || t.fontSize)) })} /></label>
                <label>On phones <input type="number" className="bs-input" min={8} max={120} placeholder="same" value={t.mobileSize ?? ""} onChange={(e) => set(k, { mobileSize: e.target.value ? Math.max(8, Math.min(120, Number(e.target.value))) : undefined })} /></label>
                <label>Weight
                  <select className="bs-input" value={t.fontWeight} onChange={(e) => set(k, { fontWeight: Number(e.target.value) })}>
                    {[300, 400, 500, 600, 700, 800, 900].map((w) => <option key={w} value={w}>{({ 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra bold", 900: "Black" } as Record<number, string>)[w]}</option>)}
                  </select>
                </label>
                <label>Line height <input type="number" className="bs-input" min={0.8} max={3} step={0.05} value={t.lineHeight} onChange={(e) => set(k, { lineHeight: Math.max(0.8, Math.min(3, Number(e.target.value) || t.lineHeight)) })} /></label>
                <label>Letter spacing <input type="number" className="bs-input" min={-0.1} max={0.5} step={0.01} value={t.letterSpacing} onChange={(e) => set(k, { letterSpacing: Math.max(-0.1, Math.min(0.5, Number(e.target.value))) })} /></label>
                <label className="bs-check-inline"><input type="checkbox" checked={!!t.uppercase} onChange={(e) => set(k, { uppercase: e.target.checked || undefined })} /> CAPITALS</label>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className="bs-btn" onClick={() => {
        const n = tidy();
        showDialog({ message: n ? `Tidied ${n} heading${n === 1 ? "" : "s"} and text block${n === 1 ? "" : "s"}: each now uses the text style that fits it, so the site is consistent everywhere. Undo with ⌘Z.` : "Everything already uses a text style. 👍" });
      }}>✨ Tidy up typography (whole site)</button>
      <p className="bs-hint" style={{ margin: 0 }}>Change a style here and every block using it changes, on every page. Tidy up gives every heading and text the style that fits it.</p>
    </div>
  );
}
