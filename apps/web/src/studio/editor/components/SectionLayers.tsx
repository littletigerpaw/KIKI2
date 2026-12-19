/**
 * A section's moving background (a short silent video loop) and its shaped top and bottom edges.
 */
import { useState } from "react";
import { EDGE_LABELS, EDGE_SHAPES, edgePaths, type DesignNode, type Edge, type EdgeShape, type Style } from "@kiki-studio/schema";
import { safeUrl } from "@kiki-studio/renderer";
import { useEditor, useHost } from "../context";
import { CheckField, ColorField, NumberField, TextField } from "./fields";

/** Room kept between a shaped edge and the blocks, so they don't sit on the shape. */
export function roomFor(style: Style, height: number): Partial<Style> {
  const now = style.paddingY ?? style.padding ?? 0;
  const need = Math.min(400, height + 16);
  return now >= need ? {} : { paddingY: need, ...(style.padding !== undefined && style.paddingX === undefined ? { paddingX: style.padding } : {}) };
}

export function VideoFile({ src, onChange }: { src: string; onChange: (src: string | undefined) => void }) {
  const { onUploadVideo } = useHost();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const pick = async (file: File | undefined) => {
    if (!file || !onUploadVideo) return;
    setBusy(true);
    setError(undefined);
    try {
      onChange(await onUploadVideo(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that video");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bs-upload">
      {onUploadVideo && (
        <label className={`bs-btn is-primary bs-upload-btn${busy ? " is-busy" : ""}`}>
          {busy ? "Uploading…" : src ? "Replace the video" : "Upload a video (MP4, WebM)"}
          <input type="file" accept="video/mp4,video/webm,.mp4,.webm" hidden disabled={busy}
            onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      <TextField label="Or a link to a video file" value={src} onChange={(v) => onChange(v.trim() || undefined)} />
      {error && <p className="bs-upload-error">{error}</p>}
    </div>
  );
}

function ShapePreview({ shape, flip, top }: { shape: EdgeShape | null; flip?: boolean; top?: boolean }) {
  const t = [top ? "scaleY(-1)" : "", flip ? "scaleX(-1)" : ""].filter(Boolean).join(" ");
  return (
    <svg viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden style={{ width: "100%", height: 18, display: "block", transform: t || undefined }}>
      {shape ? edgePaths(shape).map(([d, o], i) => <path key={i} d={d} fill="currentColor" opacity={o} />) : <rect x="0" y="100" width="1200" height="20" fill="currentColor" />}
    </svg>
  );
}

function EdgeFields({ node, side }: { node: DesignNode; side: "top" | "bottom" }) {
  const setStyle = useEditor((s) => s.setStyle);
  const edges = node.style.edges ?? {};
  const edge = edges[side];
  const set = (next: Edge | undefined) => {
    const all = { ...edges, [side]: next };
    if (!next) delete all[side];
    const room = next && !edge ? roomFor(node.style, next.height) : {};
    setStyle(node.id, { edges: all.top || all.bottom ? all : undefined, ...room });
  };
  return (
    <div className="bs-edge">
      <span className="bs-field-label">{side === "top" ? "Top edge" : "Bottom edge"}</span>
      <div className="bs-edgegrid" role="group" aria-label={side === "top" ? "Top edge shape" : "Bottom edge shape"}>
        {([null, ...EDGE_SHAPES] as const).map((shape) => (
          <button key={shape ?? "none"} type="button" className={`bs-edgeopt${(edge?.shape ?? null) === shape ? " is-active" : ""}`}
            aria-pressed={(edge?.shape ?? null) === shape} title={shape ? EDGE_LABELS[shape] : "Straight"}
            onClick={() => set(shape ? { height: 60, ...edge, shape } : undefined)}>
            <ShapePreview shape={shape} top={side === "top"} flip={edge?.flip} />
            <span>{shape ? EDGE_LABELS[shape] : "Straight"}</span>
          </button>
        ))}
      </div>
      {edge && (
        <>
          <div className="bs-row">
            <NumberField label="Height (px)" min={8} max={240} step={4} value={edge.height} onChange={(h) => set({ ...edge, height: Math.max(8, Math.min(240, h ?? 60)) })} />
            <CheckField label="Mirror" checked={!!edge.flip} onChange={(flip) => set({ ...edge, flip: flip || undefined })} />
          </div>
          <ColorField label="Color it cuts into" value={edge.color} onChange={(color) => set({ ...edge, color })} />
        </>
      )}
    </div>
  );
}

/** Sections only: moving background and edges (shown with the background settings). */
export function SectionLayerFields({ node }: { node: DesignNode }) {
  const setStyle = useEditor((s) => s.setStyle);
  const st = node.style;
  return (
    <>
      <h4 className="bs-subhead">Moving background (video)</h4>
      <VideoFile src={st.backgroundVideo ?? ""} onChange={(backgroundVideo) => setStyle(node.id, { backgroundVideo, ...(backgroundVideo && st.overlay === undefined ? { overlay: 30 } : {}) })} />
      {st.backgroundVideo && !safeUrl(st.backgroundVideo) && <p className="bs-upload-error">That isn't a web address (it should start with https:// or /).</p>}
      {st.backgroundVideo && (
        <>
          <CheckField label="Play on phones too (uses visitors' data)" checked={!!st.videoOnPhones} onChange={(on) => setStyle(node.id, { videoOnPhones: on || undefined })} />
          <p className="bs-hint">
            A short silent loop works best (10–20 seconds, under 30 MB). {st.backgroundImage
              ? "The background photo shows while it loads, on phones and for people who turn off motion."
              : "Add a background photo above too: it shows while the video loads, on phones and for people who turn off motion."}
            {" "}Darken it with "Darken the photo" so words stay readable.
          </p>
        </>
      )}
      <h4 className="bs-subhead">Edges</h4>
      <EdgeFields node={node} side="top" />
      <EdgeFields node={node} side="bottom" />
      {(st.edges?.top || st.edges?.bottom) && (
        <p className="bs-hint">The shape is painted in the color of the section next to it (or the page), so this section looks shaped. Pick a color if it doesn't match.</p>
      )}
    </>
  );
}
