import { useEffect, useMemo, useState } from "react";
import { useEditor, useEditorStore, useHost, type MediaItem } from "../context";

type Filter = "all" | "image" | "audio" | "video" | "unused";
const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

/**
 * 🖼 Media library: every photo and music file uploaded, to reuse anywhere (add to the page, or pick for a field) and
 * to clear out what nothing uses. Files still used anywhere (this design or the rest of the business) can't be deleted.
 */
export function MediaLibrary() {
  const open = useEditor((s) => s.mediaOpen);
  const pick = useEditor((s) => s.mediaPick);
  const close = useEditor((s) => s.closeMedia);
  const sectionSelected = useEditor((st) => (st.selectedId ? st.doc.nodes[st.selectedId]?.type === "container" : false));
  const doc = useEditor((s) => s.doc);
  const showDialog = useEditor((s) => s.showDialog);
  const store = useEditorStore();
  const { media, onUploadImage } = useHost();
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = () => media?.list().then(setItems, (e) => setError(e instanceof Error ? e.message : "Couldn't load your media"));
  useEffect(() => {
    if (!open) return;
    setError(undefined);
    void load();
    if (pick) setFilter("image");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".bs-dialog") && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Files this design uses right now (even before it's saved), so they're never offered for deletion
  const inDesign = useMemo(() => (open ? JSON.stringify(doc) : ""), [open, doc]);
  if (!open || !media) return null;

  const shown = (items ?? []).filter((m) =>
    (filter === "all" || (filter === "unused" ? !m.used && !inDesign.includes(m.name) : m.kind === filter)) &&
    (!query || m.name.includes(query.toLowerCase())));
  const unusedCount = (items ?? []).filter((m) => !m.used && !inDesign.includes(m.name)).length;

  const use = (m: MediaItem) => {
    if (pick) { pick(m.url); close(); return; }
    const s0 = store.getState();
    const box = s0.selectedId ? s0.doc.nodes[s0.selectedId] : undefined;
    if (m.kind === "video") {
      // A moving background for the selected section
      if (box?.type === "container") { s0.setStyle(box.id, { backgroundVideo: m.url }); close(); }
      return;
    }
    if (m.kind !== "image") return;
    // Into the selected image, or as a new image block after the selection
    const s = store.getState();
    const sel = s.selectedId ? s.doc.nodes[s.selectedId] : undefined;
    if (sel?.type === "image") s.setProps(sel.id, { src: m.url });
    else if (sel?.type === "logos") { if (sel.props.logos.length < 24) s.setProps(sel.id, { logos: [...sel.props.logos, { src: m.url, alt: "" }] }); }
    else if (sel?.type === "gallery") { if (sel.props.photos.length < 60) s.setProps(sel.id, { photos: [...sel.props.photos, { src: m.url, alt: "" }] }); }
    else {
      s.addNode("image");
      const id = store.getState().selectedId;
      if (id) store.getState().setProps(id, { src: m.url, alt: "" });
    }
    close();
  };
  const remove = (m: MediaItem) => showDialog({
    message: `Delete this ${m.kind === "audio" ? "music file" : m.kind === "video" ? "video" : "photo"} for good? Nothing uses it any more.`, okLabel: "Delete", danger: true,
    onOk: async () => {
      setBusy(true);
      try { await media.remove!(m); setItems((list) => (list ?? []).filter((x) => x.url !== m.url)); }
      catch (e) { setError(e instanceof Error ? e.message : "Couldn't delete it"); }
      finally { setBusy(false); }
    },
  });
  const upload = async (files: FileList | null) => {
    if (!files?.length || !onUploadImage) return;
    setBusy(true);
    setError(undefined);
    try {
      for (const f of [...files].filter((x) => x.type.startsWith("image/")).slice(0, 20)) await onUploadImage(f);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bs-modal-backdrop" onClick={close}>
      <div className="bs-modal bs-media" role="dialog" aria-modal="true" aria-label="Media library" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">🖼 {pick ? "Choose a photo" : "Media library"}</h2>
            <p className="bs-modal-sub">{pick ? "Click a photo to use it." : "Every photo and music file you've uploaded. Click a photo to add it to the page (or into the selected image or gallery)."}</p>
          </div>
          <div className="bs-row" style={{ gap: 6, alignItems: "flex-start" }}>
            {onUploadImage && (
              <label className={`bs-btn is-primary${busy ? " is-busy" : ""}`}>
                {busy ? "Working…" : "＋ Upload photos"}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden disabled={busy} onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
              </label>
            )}
            <button type="button" className="bs-btn" onClick={close} aria-label="Close">✕</button>
          </div>
        </header>
        <div className="bs-media-tools">
          <div className="bs-segmented" role="group" aria-label="Show">
            {(["all", "image", "audio", "video", "unused"] as Filter[]).map((f) => (
              <button key={f} type="button" className={filter === f ? "is-active" : ""} onClick={() => setFilter(f)}>
                {{ all: "All", image: "Photos", audio: "Music", video: "Videos", unused: `Not used (${unusedCount})` }[f]}
              </button>
            ))}
          </div>
          <input className="bs-input" style={{ maxWidth: 220 }} placeholder="Search file names" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search" />
          {items && <span className="bs-hint" style={{ margin: 0 }}>{items.length} files · {size(items.reduce((t, m) => t + m.size, 0))}</span>}
        </div>
        {error && <p className="bs-upload-error" style={{ margin: "0 20px" }}>{error}</p>}
        <div className="bs-media-grid">
          {items === null && <p className="bs-hint">Loading…</p>}
          {items && shown.length === 0 && <p className="bs-hint">{filter === "unused" ? "Everything you uploaded is in use. 👍" : "Nothing here yet."}</p>}
          {shown.map((m) => {
            const here = inDesign.includes(m.name);
            const free = !m.used && !here;
            return (
              <figure key={m.url} className={`bs-media-item${free ? " is-unused" : ""}`}>
                <button type="button" className="bs-media-thumb" onClick={() => use(m)} disabled={(m.kind === "audio" && !pick) || (m.kind === "video" && (!!pick || !sectionSelected))}
                  title={m.kind === "image" ? (pick ? "Use this photo" : "Add to the page") : m.kind === "video" ? (sectionSelected ? "Play it behind the selected section" : "Select a section first to play it behind it") : m.name}>
                  {m.kind === "image" ? <img src={m.url} alt="" loading="lazy" /> : m.kind === "video" ? <video src={m.url} muted preload="metadata" aria-hidden /> : <span aria-hidden>♪</span>}
                </button>
                <figcaption>
                  <span>{here ? "On this site" : m.used ? "In use" : "Not used"} · {size(m.size)}</span>
                  {free && media.remove && !pick && <button type="button" className="bs-link-btn is-danger" disabled={busy} onClick={() => remove(m)}>Delete</button>}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>
    </div>
  );
}
