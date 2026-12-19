import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { altFromFileName, looksLikeFileName, type ImageNode, type ImageRatio } from "@kiki-studio/schema";
import { useEditor, useHost } from "../context";
import { FilterPicker } from "./FilterPicker";
import { CheckField, Field, SelectField, TextField } from "./fields";

/** Pick a photo from the computer; the host app stores it (only shown when the host can upload). */
export function ImageUpload({ src, onChange, onFile }: { src: string; onChange: (src: string) => void; onFile?: (file: File) => void }) {
  const { onUploadImage, media } = useHost();
  const openMedia = useEditor((s) => s.openMedia);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!onUploadImage) return null;
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      onChange(await onUploadImage(file));
      onFile?.(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that image");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bs-upload">
      {src && <img src={src} alt="" className="bs-upload-preview" />}
      <label className={`bs-btn is-primary bs-upload-btn${busy ? " is-busy" : ""}`}>
        {busy ? "Uploading…" : src ? "Replace image" : "Upload image"}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden disabled={busy}
          onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {media && <button type="button" className="bs-btn bs-upload-btn" disabled={busy} onClick={() => openMedia(onChange)} title="Pick a photo you uploaded before">🖼 Library</button>}
      {error && <p className="bs-upload-error">{error}</p>}
    </div>
  );
}

const SHAPES: { value: ImageRatio | "original"; label: string }[] = [
  { value: "original", label: "Original shape" },
  { value: "1:1", label: "Square" },
  { value: "circle", label: "Circle" },
  { value: "4:3", label: "Landscape 4:3" },
  { value: "3:2", label: "Landscape 3:2" },
  { value: "16:9", label: "Wide 16:9" },
  { value: "21:9", label: "Banner 21:9" },
  { value: "3:4", label: "Portrait 3:4" },
  { value: "2:3", label: "Portrait 2:3" },
  { value: "9:16", label: "Story 9:16" },
];

/** An image block: the photo, its crop (shape, focus point, zoom) and its description. */
export function ImageFields({ node }: { node: ImageNode }) {
  const setProps = useEditor((s) => s.setProps);
  const props = (patch: Partial<ImageNode["props"]>) => setProps(node.id, patch);
  const p = node.props;
  return (
    <>
      <ImageUpload src={p.src} onChange={(src) => props({ src })}
        onFile={(file) => {
          // A first guess at the description from a helpful file name, if there isn't one yet
          const guess = altFromFileName(file.name);
          if (guess && (!p.alt.trim() || looksLikeFileName(p.alt))) props({ alt: guess });
        }} />
      <TextField label="Image URL" value={p.src} onChange={(src) => props({ src })} />
      {p.src && <CropTool node={node} />}
      {p.src && <FilterPicker src={p.src} filter={p.filter} colorOnHover={p.colorOnHover} onChange={(patch) => props(patch)} />}
      {p.src && (
        <details className="bs-more" open={!!p.hoverSrc}>
          <summary>Second photo when pointed at{p.hoverSrc ? " ✓" : ""}</summary>
          <ImageUpload src={p.hoverSrc ?? ""} onChange={(hoverSrc) => props({ hoverSrc: hoverSrc || undefined })} />
          {p.hoverSrc && <button type="button" className="bs-btn" onClick={() => props({ hoverSrc: undefined })}>Remove the second photo</button>}
          <p className="bs-hint">It fades in when someone points at the photo (on computers), like a product being worn or a dish up close. It uses the same shape and crop. Shows in Preview and on your site.</p>
        </details>
      )}
      <AltText node={node} />
    </>
  );
}

function CropTool({ node }: { node: ImageNode }) {
  const setProps = useEditor((s) => s.setProps);
  const props = (patch: Partial<ImageNode["props"]>) => setProps(node.id, patch);
  const p = node.props;
  const focus = p.focus ?? { x: 50, y: 50 };
  const sized = !!p.ratio || node.style.height !== undefined;

  const ratio = p.ratio === "circle" ? "1 / 1" : p.ratio?.replace(":", " / ");
  const pos = `${focus.x}% ${focus.y}%`;
  const zoom = (p.zoom ?? 100) / 100;
  const tall = p.ratio === "3:4" || p.ratio === "2:3" || p.ratio === "9:16";
  const preview: CSSProperties = { aspectRatio: ratio ?? "4 / 3", borderRadius: p.ratio === "circle" ? "50%" : 6, maxWidth: tall ? 140 : 220 };

  return (
    <div className="bs-crop">
      <SelectField label="Crop to a shape" value={p.ratio ?? "original"} options={SHAPES}
        onChange={(v) => props({ ratio: v === "original" ? undefined : v })} />
      {sized && (
        <SelectField label="Fit" value={p.fit ?? "cover"}
          options={[{ value: "cover", label: "Fill the shape (trims the edges)" }, { value: "contain", label: "Show the whole photo" }]}
          onChange={(fit) => props({ fit: fit === "cover" ? undefined : fit })} />
      )}
      <FocusPicker src={p.src} value={p.focus} onChange={(focus) => props({ focus })} />
      <Field label={`Zoom: ${Math.round(zoom * 100)}%`}>
        <input type="range" className="bs-range" min={100} max={400} step={5} value={p.zoom ?? 100}
          onChange={(e) => { const z = Number(e.target.value); props({ zoom: z > 100 ? z : undefined }); }} />
      </Field>
      <div className="bs-crop-result">
        <span className="bs-field-label">Result</span>
        <div className="bs-crop-frame" style={preview}>
          <img src={p.src} alt="" style={{ objectFit: p.fit ?? "cover", objectPosition: pos, transform: zoom > 1 ? `scale(${zoom})` : undefined, transformOrigin: pos }} />
        </div>
      </div>
      {(p.ratio || p.focus || p.zoom || p.fit) && (
        <button type="button" className="bs-btn" onClick={() => props({ ratio: undefined, focus: undefined, zoom: undefined, fit: undefined })}>Reset crop</button>
      )}
      <p className="bs-hint">Your original photo is kept: the crop only changes how it shows here.</p>
    </div>
  );
}

/** Tap or drag on the photo to choose the point that always stays in view when it's cropped. */
export function FocusPicker({ src, value, onChange }: { src: string; value: { x: number; y: number } | undefined; onChange: (focus: { x: number; y: number }) => void }) {
  const box = useRef<HTMLImageElement>(null);
  const dragging = useRef(false);
  const focus = value ?? { x: 50, y: 50 };
  const place = (e: PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return;
    const clamp = (v: number) => Math.round(Math.min(100, Math.max(0, v)));
    onChange({ x: clamp(((e.clientX - r.left) / r.width) * 100), y: clamp(((e.clientY - r.top) / r.height) * 100) });
  };
  return (
    <Field label="Focus point: tap the part that must stay in view">
      <span className="bs-focus">
        <img ref={box} src={src} alt="" draggable={false}
          onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); place(e); }}
          onPointerMove={(e) => { if (dragging.current) place(e); }}
          onPointerUp={() => { dragging.current = false; }}
          onPointerCancel={() => { dragging.current = false; }} />
        <i style={{ left: `${focus.x}%`, top: `${focus.y}%` }} aria-hidden />
      </span>
    </Field>
  );
}

function AltText({ node }: { node: ImageNode }) {
  const setProps = useEditor((s) => s.setProps);
  const { onDescribeImage } = useHost();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const p = node.props;
  const props = (patch: Partial<ImageNode["props"]>) => setProps(node.id, patch);
  const write = async () => {
    if (!onDescribeImage || !p.src) return;
    setBusy(true);
    setError(undefined);
    try {
      const alt = (await onDescribeImage(p.src)).trim();
      if (alt) props({ alt: alt.slice(0, 250), decorative: undefined });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't describe that image");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bs-alt">
      <CheckField label="🔍 Enlarge when tapped (full screen, swipe through this section's photos)" checked={!!p.lightbox}
        onChange={(on) => props({ lightbox: on || undefined })} />
      <CheckField label="Decorative only (no description needed)" checked={!!p.decorative}
        onChange={(on) => props({ decorative: on || undefined })} />
      {!p.decorative && (
        <>
          <TextField label="Description (alt text): what does the photo show?" multiline value={p.alt} onChange={(alt) => props({ alt })} />
          {onDescribeImage && p.src && (
            <button type="button" className={`bs-btn${busy ? " is-busy" : ""}`} disabled={busy} onClick={() => void write()}>
              {busy ? "Looking at the photo…" : "✨ Write it for me"}
            </button>
          )}
          {error && <p className="bs-upload-error">{error}</p>}
          {!p.alt.trim() ? (
            <p className="bs-hint">Read aloud to blind visitors and used by Google. E.g. "Two baristas pouring latte art at our counter".</p>
          ) : looksLikeFileName(p.alt) ? (
            <p className="bs-hint">That looks like a file name: describe what's in the photo instead.</p>
          ) : null}
        </>
      )}
    </div>
  );
}
