/**
 * The Logo strip's settings: its logos (upload several at once, add from the library, each with its name and an
 * optional link, in order), a row or scrolling, their height, the space between, and grey until pointed at.
 */
import { useState } from "react";
import type { DesignNode } from "@kiki-studio/schema";
import { useEditor, useEditorStore, useHost } from "../context";
import { CheckField, NumberField, SelectField } from "./fields";

type LogosNode = Extract<DesignNode, { type: "logos" }>;
type Logo = LogosNode["props"]["logos"][number];
const MAX = 24;

/** A first guess at a logo's name from its file ("acme-co_logo.png" → "Acme co"). */
const nameFrom = (file: string) => {
  const base = file.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").replace(/\b(logo|final|copy|white|black|\d+x\d*)\b/gi, "").replace(/\s+/g, " ").trim();
  return base ? base[0]!.toUpperCase() + base.slice(1) : "";
};

export function LogosFields({ node }: { node: LogosNode }) {
  const setProps = useEditor((s) => s.setProps);
  const openMedia = useEditor((s) => s.openMedia);
  const store = useEditorStore();
  const { onUploadImage, media } = useHost();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const p = node.props;
  const set = (patch: Partial<LogosNode["props"]>) => setProps(node.id, patch);
  const now = (): Logo[] => { const n = store.getState().doc.nodes[node.id]; return n?.type === "logos" ? n.props.logos : []; };
  const setLogos = (logos: Logo[]) => setProps(node.id, { logos: logos.slice(0, MAX) });
  const change = (i: number, patch: Partial<Logo>) => setLogos(now().map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const move = (i: number, by: number) => {
    const list = [...now()];
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    setLogos(list);
  };
  const placeholders = p.logos.filter((l) => l.src.startsWith("data:image/svg+xml")).length;

  const upload = async (files: File[]) => {
    if (!onUploadImage || !files.length) return;
    const take = files.slice(0, MAX - now().length);
    setError(take.length < files.length ? `A logo strip holds ${MAX} logos, so ${files.length - take.length} weren't added.` : undefined);
    for (const [k, f] of take.entries()) {
      setBusy(`Uploading ${k + 1} of ${take.length}…`);
      try {
        const src = await onUploadImage(f);
        setLogos([...now(), { src, alt: nameFrom(f.name) }]);
      } catch (e) {
        setError(`${f.name}: ${e instanceof Error ? e.message : "couldn't upload it"}`);
      }
    }
    setBusy(undefined);
  };

  return (
    <>
      <div className="bs-gallery-add">
        {onUploadImage && (
          <label className={`bs-btn is-primary${busy ? " is-busy" : ""}`}>
            {busy ?? "＋ Upload logos"}
            <input type="file" accept="image/png,image/webp,image/jpeg,image/gif" multiple hidden disabled={!!busy || p.logos.length >= MAX}
              onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
          </label>
        )}
        {media && (
          <button type="button" className="bs-btn" disabled={!!busy || p.logos.length >= MAX} title="Add a logo you uploaded before"
            onClick={() => openMedia((src) => setLogos([...now(), { src, alt: "" }]))}>🖼 Library</button>
        )}
        {placeholders > 0 && (
          <button type="button" className="bs-btn" onClick={() => setLogos(now().filter((l) => !l.src.startsWith("data:image/svg+xml")))}
            title="Remove the made-up logos this strip started with">Remove the {placeholders} examples</button>
        )}
      </div>
      {error && <p className="bs-upload-error">{error}</p>}
      <p className="bs-hint" style={{ marginTop: 4 }}>PNG logos with a see-through background look best. Use only logos you have permission to show.</p>
      <ol className="bs-gallery-list">
        {p.logos.map((l, i) => (
          <li key={`${i}-${l.src.slice(0, 80)}`}>
            <img src={l.src} alt="" className="bs-logo-thumb" />
            <div className="bs-gallery-words">
              <input className="bs-input" value={l.alt} placeholder="Whose logo (name)" aria-label={`Logo ${i + 1}: name`}
                aria-invalid={!l.alt.trim() || undefined} onChange={(e) => change(i, { alt: e.target.value.slice(0, 120) })} />
              <input className="bs-input" value={l.href ?? ""} placeholder="Link (optional): https://…" aria-label={`Logo ${i + 1}: link`}
                onChange={(e) => change(i, { href: e.target.value.trim().slice(0, 1000) || undefined })} />
            </div>
            <div className="bs-gallery-tools">
              <button type="button" className="bs-icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move logo ${i + 1} earlier`} title="Earlier">↑</button>
              <button type="button" className="bs-icon-btn" disabled={i === p.logos.length - 1} onClick={() => move(i, 1)} aria-label={`Move logo ${i + 1} later`} title="Later">↓</button>
              <button type="button" className="bs-icon-btn" onClick={() => setLogos(now().filter((_, j) => j !== i))} aria-label={`Remove logo ${i + 1}`} title="Remove">✕</button>
            </div>
          </li>
        ))}
      </ol>
      <SelectField label="Show them" value={p.look} onChange={(look) => set({ look })}
        options={[{ value: "row", label: "In a row (wrapping)" }, { value: "scroll", label: "Scrolling slowly in a loop" }]} />
      {p.look === "scroll" && <p className="bs-hint" style={{ marginTop: 0 }}>Scrolls in Preview and on your site; pauses when pointed at, and stands still for people who turn off motion.</p>}
      <div className="bs-row">
        <NumberField label="Logo height (px)" min={20} max={120} step={4} value={p.height} onChange={(v) => set({ height: Math.max(20, Math.min(120, v ?? 40)) })} />
        <NumberField label="Space between (px)" min={16} max={96} step={4} value={p.gap} onChange={(v) => set({ gap: Math.max(16, Math.min(96, v ?? 48)) })} />
      </div>
      <CheckField label="Grey until pointed at" checked={p.grey} onChange={(grey) => set({ grey })} />
    </>
  );
}
