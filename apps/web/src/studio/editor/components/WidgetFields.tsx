import { altFromFileName, type CountdownNode, type FaqNode, type SlideshowNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { ImageUpload } from "./ImageFields";
import { LinkField } from "./LinkField";
import { CheckField, Field, NumberField, SelectField, TextField } from "./fields";

/** Moves item i of a list by dir (-1 up, +1 down). */
function move<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

function ItemActions({ i, count, onMove, onRemove, min = 1 }: { i: number; count: number; onMove: (dir: -1 | 1) => void; onRemove: () => void; min?: number }) {
  return (
    <div className="bs-actions">
      <button type="button" title="Move up" disabled={i === 0} onClick={() => onMove(-1)}>↑</button>
      <button type="button" title="Move down" disabled={i === count - 1} onClick={() => onMove(1)}>↓</button>
      <button type="button" title="Remove" className="is-danger" disabled={count <= min} onClick={onRemove}>✕</button>
    </div>
  );
}

export function FaqFields({ node }: { node: FaqNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const items = (next: FaqNode["props"]["items"]) => setProps(node.id, { items: next });
  return (
    <>
      <SelectField label="Look" value={p.look} options={[{ value: "cards", label: "Cards" }, { value: "lines", label: "Lines between" }, { value: "plain", label: "Plain" }]}
        onChange={(look) => setProps(node.id, { look })} />
      <CheckField label="First answer open" checked={!!p.openFirst} onChange={(openFirst) => setProps(node.id, { openFirst: openFirst || undefined })} />
      <CheckField label="Tell search engines these are FAQs" checked={p.seo !== false} onChange={(on) => setProps(node.id, { seo: on ? undefined : false })} />
      {p.items.map((item, i) => (
        <div key={i} className="bs-menu-item">
          <div className="bs-row" style={{ alignItems: "center", justifyContent: "space-between" }}>
            <span className="bs-field-label">Question {i + 1}</span>
            <ItemActions i={i} count={p.items.length} onMove={(dir) => items(move(p.items, i, dir))} onRemove={() => items(p.items.filter((_, k) => k !== i))} />
          </div>
          <TextField label="Question" value={item.q} onChange={(q) => items(p.items.map((x, k) => (k === i ? { ...x, q } : x)))} />
          <TextField label="Answer" multiline value={item.a} onChange={(a) => items(p.items.map((x, k) => (k === i ? { ...x, a } : x)))} />
        </div>
      ))}
      {p.items.length < 40 && (
        <button type="button" className="bs-btn" onClick={() => items([...p.items, { q: "A new question?", a: "The answer." }])}>＋ Add a question</button>
      )}
    </>
  );
}

export function SlideshowFields({ node }: { node: SlideshowNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const slides = (next: SlideshowNode["props"]["slides"]) => setProps(node.id, { slides: next });
  const patch = (i: number, change: Partial<SlideshowNode["props"]["slides"][number]>) => slides(p.slides.map((x, k) => (k === i ? { ...x, ...change } : x)));
  return (
    <>
      <div className="bs-row">
        <SelectField label="Shape" value={p.ratio}
          options={[{ value: "16:9", label: "Wide 16:9" }, { value: "21:9", label: "Banner 21:9" }, { value: "4:3", label: "4:3" }, { value: "3:2", label: "3:2" }, { value: "1:1", label: "Square" }, { value: "3:4", label: "Portrait" }]}
          onChange={(ratio) => setProps(node.id, { ratio })} />
        <SelectField label="On computers, show" value={p.perView ?? 1}
          options={[{ value: 1, label: "1 at a time" }, { value: 2, label: "2 at a time" }, { value: 3, label: "3 at a time" }, { value: 4, label: "4 at a time" }]}
          onChange={(perView) => setProps(node.id, { perView: perView === 1 ? undefined : perView })} />
      </div>
      <NumberField label="Change slides every (seconds, 0 = off)" min={0} max={30} value={p.autoplay} onChange={(autoplay) => setProps(node.id, { autoplay: autoplay ?? 0 })} />
      <div className="bs-row">
        <CheckField label="Arrows" checked={p.arrows} onChange={(arrows) => setProps(node.id, { arrows })} />
        <CheckField label="Dots" checked={p.dots} onChange={(dots) => setProps(node.id, { dots })} />
      </div>
      <p className="bs-hint" style={{ marginTop: 0 }}>Visitors can always swipe. Autoplay pauses while someone hovers or taps, and stays off for people who turn off motion.</p>
      {p.slides.map((s, i) => (
        <div key={i} className="bs-menu-item">
          <div className="bs-row" style={{ alignItems: "center", justifyContent: "space-between" }}>
            <span className="bs-field-label">Slide {i + 1}</span>
            <ItemActions i={i} count={p.slides.length} onMove={(dir) => slides(move(p.slides, i, dir))} onRemove={() => slides(p.slides.filter((_, k) => k !== i))} />
          </div>
          <ImageUpload src={s.src} onChange={(src) => patch(i, { src })}
            onFile={(file) => { const alt = altFromFileName(file.name); if (alt) patch(i, { alt }); }} />
          <TextField label="Image URL" value={s.src} onChange={(src) => patch(i, { src })} />
          <TextField label="What the photo shows (alt text)" value={s.alt} onChange={(alt) => patch(i, { alt })} />
          <TextField label="Caption (optional)" value={s.caption ?? ""} onChange={(caption) => patch(i, { caption: caption || undefined })} />
          <CheckField label="Goes somewhere when tapped" checked={!!s.href} onChange={(on) => patch(i, { href: on ? "#/" : undefined })} />
          {s.href && <LinkField value={s.href} onChange={(href) => patch(i, { href })} />}
        </div>
      ))}
      {p.slides.length < 20 && (
        <button type="button" className="bs-btn" onClick={() => slides([...p.slides, { src: `https://picsum.photos/seed/kiki-slide-${p.slides.length + 1}/1600/900`, alt: `Slide ${p.slides.length + 1}` }])}>＋ Add a slide</button>
      )}
    </>
  );
}

// <input type="datetime-local"> works in the computer's own time zone, without one written
const toLocal = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function CountdownFields({ node }: { node: CountdownNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  return (
    <>
      <Field label="Count down to (your time zone)">
        <input type="datetime-local" className="bs-input" value={toLocal(p.to)}
          onChange={(e) => { const d = new Date(e.target.value); if (!Number.isNaN(d.getTime())) setProps(node.id, { to: d.toISOString() }); }} />
      </Field>
      <TextField label="Words under it" value={p.label} onChange={(label) => setProps(node.id, { label })} />
      <TextField label="When the time comes, show" value={p.done} onChange={(done) => setProps(node.id, { done })} />
      <div className="bs-row">
        <SelectField label="Look" value={p.look} options={[{ value: "boxes", label: "Boxes in my brand color" }, { value: "plain", label: "Plain numbers" }]}
          onChange={(look) => setProps(node.id, { look })} />
        <CheckField label="Seconds" checked={!!p.seconds} onChange={(seconds) => setProps(node.id, { seconds: seconds || undefined })} />
      </div>
    </>
  );
}
