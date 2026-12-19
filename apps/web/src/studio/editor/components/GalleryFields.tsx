/**
 * The Gallery block's settings: its photos (upload several at once, add from the library, put in order, say what
 * each shows, ✨ describe the ones without words, a caption), then the layout, columns, shape, spacing, corners,
 * enlarging when tapped and where captions show.
 */
import { useState } from "react";
import type { DesignNode } from "@kiki-studio/schema";
import { useEditor, useEditorStore, useHost } from "../context";
import { FilterPicker } from "./FilterPicker";
import { CheckField, NumberField, SelectField } from "./fields";

type GalleryNode = Extract<DesignNode, { type: "gallery" }>;
type Photo = GalleryNode["props"]["photos"][number];
const MAX = 60;

export function GalleryFields({ node }: { node: GalleryNode }) {
  const setProps = useEditor((s) => s.setProps);
  const openMedia = useEditor((s) => s.openMedia);
  const store = useEditorStore();
  const { onUploadImage, onDescribeImage, media } = useHost();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const p = node.props;
  const set = (patch: Partial<GalleryNode["props"]>) => setProps(node.id, patch);
  // Uploads and ✨ finish one by one: always build on the photos as they are now, not as they were when it started
  const now = (): Photo[] => { const n = store.getState().doc.nodes[node.id]; return n?.type === "gallery" ? n.props.photos : []; };
  const setPhotos = (photos: Photo[]) => setProps(node.id, { photos: photos.slice(0, MAX) });
  const change = (i: number, patch: Partial<Photo>) => setPhotos(now().map((ph, j) => (j === i ? { ...ph, ...patch } : ph)));
  const move = (i: number, by: number) => {
    const list = [...now()];
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    setPhotos(list);
  };

  const upload = async (files: File[]) => {
    if (!onUploadImage || !files.length) return;
    const room = MAX - now().length;
    const take = files.slice(0, room);
    setError(room < files.length ? `A gallery holds ${MAX} photos, so ${files.length - take.length} weren't added.` : undefined);
    for (const [k, f] of take.entries()) {
      setBusy(`Uploading ${k + 1} of ${take.length}…`);
      try {
        const src = await onUploadImage(f);
        setPhotos([...now(), { src, alt: "" }]);
      } catch (e) {
        setError(`${f.name}: ${e instanceof Error ? e.message : "couldn't upload it"}`);
      }
    }
    setBusy(undefined);
  };

  const describeAll = async () => {
    if (!onDescribeImage) return;
    const todo = now().map((ph, i) => [ph, i] as const).filter(([ph]) => ph.src && !ph.alt.trim());
    setError(undefined);
    for (const [k, [ph]] of todo.entries()) {
      setBusy(`✨ Describing ${k + 1} of ${todo.length}…`);
      try {
        const alt = (await onDescribeImage(ph.src)).trim().slice(0, 250);
        const at = now().findIndex((x) => x.src === ph.src && !x.alt.trim());
        if (alt && at >= 0) change(at, { alt });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't describe a photo");
        break;
      }
    }
    setBusy(undefined);
  };

  const undescribed = p.photos.filter((ph) => ph.src && !ph.alt.trim()).length;
  return (
    <>
      <div className="bs-gallery-add">
        {onUploadImage && (
          <label className={`bs-btn is-primary${busy ? " is-busy" : ""}`}>
            {busy ?? "＋ Upload photos"}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden disabled={!!busy || p.photos.length >= MAX}
              onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
          </label>
        )}
        {media && (
          <button type="button" className="bs-btn" disabled={!!busy || p.photos.length >= MAX} title="Add a photo you uploaded before"
            onClick={() => openMedia((src) => setPhotos([...now(), { src, alt: "" }]))}>🖼 Library</button>
        )}
      </div>
      {error && <p className="bs-upload-error">{error}</p>}
      <p className="bs-hint" style={{ marginTop: 4 }}>{p.photos.length} photo{p.photos.length === 1 ? "" : "s"}{onUploadImage ? ". Pick several at once." : "."}</p>
      {undescribed > 0 && (
        <p className="bs-hint bs-warn">
          {undescribed} without a description.{" "}
          {onDescribeImage && <button type="button" className="bs-link" disabled={!!busy} onClick={() => void describeAll()}>✨ Write them for me</button>}
        </p>
      )}
      <ol className="bs-gallery-list">
        {p.photos.map((ph, i) => (
          <li key={`${i}-${ph.src}`}>
            <img src={ph.src} alt="" />
            <div className="bs-gallery-words">
              <input className="bs-input" value={ph.alt} placeholder="What it shows" aria-label={`Photo ${i + 1}: what it shows`}
                aria-invalid={!ph.alt.trim() || undefined} onChange={(e) => change(i, { alt: e.target.value.slice(0, 250) })} />
              <input className="bs-input" value={ph.caption ?? ""} placeholder="Caption (optional)" aria-label={`Photo ${i + 1}: caption`}
                onChange={(e) => change(i, { caption: e.target.value.slice(0, 200) || undefined })} />
            </div>
            <div className="bs-gallery-tools">
              <button type="button" className="bs-icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move photo ${i + 1} earlier`} title="Earlier">↑</button>
              <button type="button" className="bs-icon-btn" disabled={i === p.photos.length - 1} onClick={() => move(i, 1)} aria-label={`Move photo ${i + 1} later`} title="Later">↓</button>
              <button type="button" className="bs-icon-btn" onClick={() => setPhotos(now().filter((_, j) => j !== i))} aria-label={`Remove photo ${i + 1}`} title="Remove">✕</button>
            </div>
          </li>
        ))}
      </ol>
      <div className="bs-row">
        <SelectField label="Layout" value={p.layout} onChange={(layout) => set({ layout })}
          options={[{ value: "grid", label: "Even grid" }, { value: "masonry", label: "Masonry (own shapes)" }]} />
        <SelectField label="Columns" value={p.columns} onChange={(columns) => set({ columns })}
          options={[2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))} />
      </div>
      {p.layout === "grid" && (
        <SelectField label="Photo shape" value={p.ratio} onChange={(ratio) => set({ ratio })}
          options={[{ value: "4:3", label: "4:3 (classic)" }, { value: "3:2", label: "3:2" }, { value: "1:1", label: "Square" }, { value: "16:9", label: "16:9 (wide)" }, { value: "3:4", label: "3:4 (tall)" }, { value: "2:3", label: "2:3 (portrait)" }]} />
      )}
      <div className="bs-row">
        <NumberField label="Space between (px)" min={0} max={40} step={2} value={p.gap} onChange={(v) => set({ gap: Math.max(0, Math.min(40, v ?? 12)) })} />
        <NumberField label="Rounded corners (px)" min={0} max={40} step={2} value={p.radius} onChange={(v) => set({ radius: Math.max(0, Math.min(40, v ?? 0)) })} />
      </div>
      <SelectField label="Captions" value={p.captions} onChange={(captions) => set({ captions })}
        options={[{ value: "none", label: "Don't show" }, { value: "below", label: "Under each photo" }, { value: "hover", label: "On the photo, when pointed at" }]} />
      <CheckField label="Enlarge when tapped (swipe through them)" checked={p.lightbox} onChange={(lightbox) => set({ lightbox })} />
      <FilterPicker src={p.photos[0]?.src ?? ""} filter={p.filter} colorOnHover={p.colorOnHover} onChange={(patch) => set(patch)} />
      <p className="bs-hint">On phones it shows 2 columns.</p>
    </>
  );
}
