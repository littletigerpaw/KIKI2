import { useEffect, useMemo, useState } from "react";
import { COLOR_KITS, FONT_PAIRS, MOTION_STYLES, currentKit, fontsHref, kitsFromColor, mixColors, onColor, type ColorKit, type FontPair } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { TextStylesSection } from "./TextStyles";
import { SwatchesSection } from "./Swatches";

const same = (a: string | undefined, b: string | undefined) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();
const pick = <T,>(list: T[], not?: (x: T) => boolean): T => {
  const pool = not ? list.filter((x) => !not(x)) : list;
  return (pool.length ? pool : list)[Math.floor(Math.random() * (pool.length || list.length))]!;
};

/** A color style as a tiny page: background, a heading line, a text line and a brand-colored button. */
function KitSwatch({ kit, active, onClick }: { kit: ColorKit; active: boolean; onClick: () => void }) {
  const surface = mixColors(kit.bg, kit.text, 0.06);
  return (
    <button type="button" className={`bs-kit${active ? " is-active" : ""}`} onClick={onClick} aria-pressed={active} title={`Use ${kit.name}`}>
      <span className="bs-kit-page" style={{ background: kit.bg }}>
        <span className="bs-kit-line" style={{ background: kit.text, width: "70%" }} />
        <span className="bs-kit-line" style={{ background: mixColors(kit.text, kit.bg, 0.45), width: "50%", height: 4 }} />
        <span className="bs-kit-row">
          <span className="bs-kit-btn" style={{ background: kit.primary, color: onColor(kit.primary) }}>Aa</span>
          <span className="bs-kit-card" style={{ background: surface }} />
        </span>
      </span>
      <span className="bs-kit-name">{kit.name}</span>
    </button>
  );
}

/**
 * Site style: one click restyles the WHOLE site: every page, section, button and pop-up.
 * Color styles, styles made from a brand color, font pairings, and Shuffle for ideas. Every change can be undone.
 */
export function StylePanel() {
  const open = useEditor((s) => s.styleOpen);
  const setOpen = useEditor((s) => s.setStyleOpen);
  const doc = useEditor((s) => s.doc);
  const restyleSite = useEditor((s) => s.restyleSite);
  const setMotion = useEditor((s) => s.setMotion);
  const setPreview = useEditor((s) => s.setPreview);
  const undo = useEditor((s) => s.undo);
  const [brand, setBrand] = useState<string>(doc.theme.primaryColor);
  const now = currentKit(doc);
  const fromBrand = useMemo(() => kitsFromColor(brand), [brand]);
  const fontsLink = useMemo(
    () => (open ? fontsHref(FONT_PAIRS.flatMap((f) => [f.body, f.heading]), "AaBbCcGgHhKkRrSsTt ") : ""),
    [open],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);
  useEffect(() => { if (open) setBrand(doc.theme.primaryColor); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const isKit = (k: ColorKit) => same(k.bg, now.bg) && same(k.text, now.text) && same(k.primary, now.primary);
  const isPair = (f: FontPair) => same(f.body, doc.theme.fontFamily) && same(f.heading, doc.theme.headingFont ?? doc.theme.fontFamily);
  const shuffle = () => restyleSite({ colors: pick(COLOR_KITS, isKit), fonts: pick(FONT_PAIRS, isPair) });

  return (
    <aside className="bs-style-panel" role="dialog" aria-label="Site style">
      {fontsLink && <link rel="stylesheet" href={fontsLink} />}
      <header className="bs-style-head">
        <div>
          <h2 className="bs-modal-title">🎨 Site style</h2>
          <p className="bs-modal-sub">Restyle every page at once. Text is kept readable automatically. Don't like it? Undo (⌘Z).</p>
        </div>
        <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
      </header>

      <div className="bs-style-actions">
        <button type="button" className="bs-btn is-primary" onClick={shuffle} title="Try a random color style and font pairing">🎲 Shuffle</button>
        <button type="button" className="bs-btn" onClick={undo}>↶ Undo</button>
      </div>

      <h3 className="bs-panel-title">Your colors</h3>
      <SwatchesSection />

      <h3 className="bs-panel-title">Color styles</h3>
      <div className="bs-kits">
        {COLOR_KITS.map((k) => <KitSwatch key={k.id} kit={k} active={isKit(k)} onClick={() => restyleSite({ colors: k })} />)}
      </div>

      <h3 className="bs-panel-title">From your brand color</h3>
      <div className="bs-row" style={{ alignItems: "center", gap: 10, padding: "0 12px 8px" }}>
        <input type="color" className="bs-color-input" aria-label="Brand color" value={/^#[0-9a-f]{6}$/i.test(brand) ? brand : "#2563eb"} onChange={(e) => setBrand(e.target.value)} />
        <span className="bs-hint" style={{ margin: 0 }}>Pick your logo's main color and choose a style made from it.</span>
      </div>
      <div className="bs-kits">
        {fromBrand.map((k) => <KitSwatch key={k.id} kit={k} active={isKit(k)} onClick={() => restyleSite({ colors: k })} />)}
      </div>

      <h3 className="bs-panel-title">Text styles</h3>
      <TextStylesSection />

      <h3 className="bs-panel-title">Motion</h3>
      <div className="bs-pairs">
        {MOTION_STYLES.map((m) => {
          const on = (doc.theme.motion ?? "") === m.id;
          return (
            <button key={m.id} type="button" className={`bs-pair bs-motion-${m.id}${on ? " is-active" : ""}`} aria-pressed={on} onClick={() => setMotion(m.id)}>
              <span className="bs-motion-icon" aria-hidden>{m.icon}</span>
              <span className="bs-pair-text"><strong>{m.name}</strong><em>{m.description}</em></span>
            </button>
          );
        })}
        <button type="button" className="bs-btn" onClick={() => { setOpen(false); setPreview(true); }}>▶ Preview to see it move</button>
        <p className="bs-hint" style={{ margin: 0 }}>People who turn off motion on their phone or computer always get a still site. Change any block's motion in its settings.</p>
      </div>

      <h3 className="bs-panel-title">Fonts</h3>
      <div className="bs-pairs">
        {FONT_PAIRS.map((f) => (
          <button key={f.id} type="button" className={`bs-pair${isPair(f) ? " is-active" : ""}`} aria-pressed={isPair(f)} onClick={() => restyleSite({ fonts: f })}>
            <span style={{ fontFamily: f.heading, fontSize: 20, fontWeight: 700 }}>Aa</span>
            <span className="bs-pair-text">
              <strong style={{ fontFamily: f.heading }}>{f.name}</strong>
              <em style={{ fontFamily: f.body }}>Body text looks like this</em>
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
