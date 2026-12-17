/**
 * The Before / after block's settings: the two photos (upload, library or link), what each shows, their labels,
 * where the handle starts, and the shape.
 */
import { useState } from "react";
import type { DesignNode } from "@kiki-studio/schema";
import { useEditor, useHost } from "../context";
import { ImageUpload } from "./ImageFields";
import { NumberField, SelectField, TextField } from "./fields";

type CompareNode = Extract<DesignNode, { type: "compare" }>;
type Side = "before" | "after";

function PhotoSide({ node, side }: { node: CompareNode; side: Side }) {
  const setProps = useEditor((s) => s.setProps);
  const { onDescribeImage } = useHost();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const p = node.props;
  const altKey = side === "before" ? "beforeAlt" : "afterAlt";
  const src = p[side];
  const describe = async () => {
    if (!onDescribeImage || !src) return;
    setBusy(true);
    setError(undefined);
    try {
      const alt = (await onDescribeImage(src)).trim();
      if (alt) setProps(node.id, { [altKey]: alt.slice(0, 250) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't describe that photo");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bs-compare-side">
      <h4 className="bs-subhead">{side === "before" ? "Before photo" : "After photo"}</h4>
      {src && <img className="bs-compare-thumb" src={src} alt="" />}
      <ImageUpload src={src} onChange={(v) => setProps(node.id, { [side]: v })} />
      <TextField label="Photo URL" value={src} onChange={(v) => setProps(node.id, { [side]: v.trim() })} />
      <TextField label="What it shows (alt text)" value={p[altKey]} onChange={(v) => setProps(node.id, { [altKey]: v.slice(0, 250) })} />
      {onDescribeImage && src && (
        <button type="button" className={`bs-btn${busy ? " is-busy" : ""}`} disabled={busy} onClick={() => void describe()}>{busy ? "Looking…" : "✨ Write it for me"}</button>
      )}
      {error && <p className="bs-upload-error">{error}</p>}
    </div>
  );
}

export function CompareFields({ node }: { node: CompareNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<CompareNode["props"]>) => setProps(node.id, patch);
  return (
    <>
      <p className="bs-hint" style={{ marginTop: 0 }}>Use two photos taken from the same spot. Visitors drag the handle (or use the arrow keys) to compare.</p>
      <PhotoSide node={node} side="before" />
      <PhotoSide node={node} side="after" />
      <button type="button" className="bs-btn" title="Swap the before and after photos"
        onClick={() => set({ before: p.after, beforeAlt: p.afterAlt, after: p.before, afterAlt: p.beforeAlt })}>⇄ Swap the photos</button>
      <div className="bs-row">
        <TextField label="Before label" value={p.beforeLabel ?? ""} onChange={(v) => set({ beforeLabel: v.slice(0, 40) || undefined })} />
        <TextField label="After label" value={p.afterLabel ?? ""} onChange={(v) => set({ afterLabel: v.slice(0, 40) || undefined })} />
      </div>
      <NumberField label="Handle starts at (% from the left)" min={0} max={100} step={5} value={p.start} onChange={(v) => set({ start: Math.max(0, Math.min(100, v ?? 50)) })} />
      <SelectField label="Shape" value={p.ratio}
        options={[{ value: "4:3", label: "4:3 (classic photo)" }, { value: "3:2", label: "3:2" }, { value: "16:9", label: "16:9 (wide)" }, { value: "1:1", label: "Square" }, { value: "3:4", label: "3:4 (tall)" }, { value: "2:3", label: "2:3 (portrait)" }]}
        onChange={(ratio) => set({ ratio })} />
    </>
  );
}
