/**
 * The Video block's settings: a YouTube or Vimeo link or an uploaded video, its title, its shape, playing by itself
 * (silent, on a loop, with a pause button), a cover picture for video files, and where it starts.
 */
import { useEffect, useState } from "react";
import type { DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { ImageUpload } from "./ImageFields";
import { VideoFile } from "./SectionLayers";
import { CheckField, Field, SelectField, TextField } from "./fields";

type VideoNode = Extract<DesignNode, { type: "video" }>;

const isFile = (url: string) => /^https?:\/\/.+\.(mp4|webm|mov)(\?.*)?$/i.test(url.trim());
const isLink = (url: string) => /youtube\.com|youtu\.be|vimeo\.com/i.test(url);
/** "1:30" or "90" → 90 seconds; "" → undefined; anything else → null (not a time). */
export function parseStart(text: string): number | undefined | null {
  const t = text.trim();
  if (!t) return undefined;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}
const showStart = (s: number | undefined) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");

export function VideoFields({ node }: { node: VideoNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<VideoNode["props"]>) => setProps(node.id, patch);
  const [start, setStart] = useState(showStart(p.start));
  useEffect(() => setStart(showStart(p.start)), [p.start]);
  const file = isFile(p.url);
  const bad = !!p.url.trim() && !file && !isLink(p.url);
  return (
    <>
      <TextField label="YouTube or Vimeo link" value={file ? "" : p.url} onChange={(url) => set({ url })} />
      <VideoFile src={file ? p.url : ""} onChange={(url) => set({ url: url ?? "" })} />
      {bad && <p className="bs-hint bs-warn">That isn't a YouTube or Vimeo link or a video file (MP4, WebM).</p>}
      <TextField label="Title (for screen readers)" value={p.title} onChange={(title) => set({ title: title.slice(0, 120) })} />
      <div className="bs-row">
        <SelectField label="Shape" value={p.ratio ?? "auto"} onChange={(v) => set({ ratio: v === "auto" ? undefined : v })}
          options={[{ value: "auto", label: file ? "The video's own" : "Wide (16:9)" }, { value: "16:9", label: "Wide (16:9)" }, { value: "4:3", label: "Classic (4:3)" },
            { value: "1:1", label: "Square" }, { value: "4:5", label: "Portrait (4:5)" }, { value: "9:16", label: "Tall, like a phone (9:16)" }]} />
        <Field label="Start at (m:ss)">
          <input className="bs-input" value={start} placeholder="0:00" aria-invalid={parseStart(start) === null || undefined}
            onChange={(e) => { setStart(e.target.value); const s = parseStart(e.target.value); if (s !== null) set({ start: s || undefined }); }} />
        </Field>
      </div>
      <CheckField label="Play by itself (silent, on a loop)" checked={!!p.autoplay} onChange={(autoplay) => set({ autoplay: autoplay || undefined, ...(autoplay ? {} : { controls: undefined }) })} />
      {p.autoplay && file && <CheckField label="Also show the play controls" checked={!!p.controls} onChange={(controls) => set({ controls: controls || undefined })} />}
      {p.autoplay && <p className="bs-hint" style={{ marginTop: 0 }}>Browsers only let videos play by themselves without sound. It gets a pause button, and stays still for people who turn off motion. It plays in Preview and on your site.</p>}
      {file && (
        <>
          <h4 className="bs-subhead">Cover picture (optional)</h4>
          <ImageUpload src={p.poster ?? ""} onChange={(poster) => set({ poster: poster || undefined })} />
          <p className="bs-hint">Shown before the video plays. Without one, the first frame shows.</p>
        </>
      )}
      {!file && <p className="bs-hint" style={{ marginTop: 0 }}>YouTube plays without tracking cookies until someone presses play.</p>}
    </>
  );
}
