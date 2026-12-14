import { useEffect, useState } from "react";
import { DesignRenderer } from "@kiki-studio/renderer";
import { buildRebuiltSite } from "@kiki-studio/templates";
import type { DesignDocument } from "@kiki-studio/schema";
import { useEditor, useEditorStore, useHost } from "../context";

const MAX = 5;
const STEPS = ["Uploading your screenshots…", "Reading your old site…", "Matching its colors and style…", "Planning your pages…", "Writing them in KIKI…"];

/** 🔁 Rebuild an old website from screenshots of its pages (and any words pasted in). Nothing is fetched from the old site. */
export function RebuildDialog() {
  const open = useEditor((s) => s.rebuildOpen);
  const setOpen = useEditor((s) => s.setRebuildOpen);
  const replaceDocument = useEditor((s) => s.replaceDocument);
  const store = useEditorStore();
  const { ai, onUploadImage } = useHost();
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<DesignDocument | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && !document.querySelector(".bs-dialog") && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, setOpen]);
  useEffect(() => () => files.forEach((f) => URL.revokeObjectURL(f.url)), [files]);
  if (!open || !ai?.rebuild) return null;

  const add = (list: FileList | null) => {
    if (!list) return;
    const images = [...list].filter((f) => f.type.startsWith("image/")).slice(0, MAX - files.length);
    setFiles([...files, ...images.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  };
  const run = async () => {
    if (!files.length && !text.trim()) return setError("Add at least one screenshot, or paste the words from your old site.");
    if (files.length && !onUploadImage) return setError("Screenshots can't be uploaded here. Paste the words instead.");
    setBusy(true);
    setError(undefined);
    setStep(0);
    const timer = setInterval(() => setStep((n) => Math.min(STEPS.length - 1, n + 1)), 3500);
    try {
      const srcs = onUploadImage ? await Promise.all(files.map((f) => onUploadImage(f.file))) : [];
      setStep(1);
      const plan = await ai.rebuild!(srcs, text);
      setResult(buildRebuiltSite(store.getState().doc, plan));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rebuilding isn't available right now");
    } finally {
      clearInterval(timer);
      setBusy(false);
    }
  };
  const use = () => {
    if (!result) return;
    replaceDocument(result);
    setResult(null);
    setFiles([]);
    setText("");
    setOpen(false);
  };

  return (
    <div className="bs-modal-backdrop" onClick={() => !busy && setOpen(false)}>
      <div className="bs-modal bs-rebuild" role="dialog" aria-modal="true" aria-label="Rebuild your old website" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">🔁 Rebuild your old website</h2>
            <p className="bs-modal-sub">Add screenshots of your current site's pages (home first, up to {MAX}) and AI rebuilds it here: your colors, your words, your pages, ready to edit. Tip: full-page screenshots work best.</p>
          </div>
          <button type="button" className="bs-btn" disabled={busy} onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        {!result ? (
          <div className="bs-lang-body">
            <label className={`bs-drop${busy ? " is-busy" : ""}`}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) add(e.dataTransfer.files); }}>
              <input type="file" accept="image/*" multiple disabled={busy || files.length >= MAX} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              <span>📸 Drop screenshots here, or click to choose ({files.length}/{MAX})</span>
            </label>
            {files.length > 0 && (
              <ol className="bs-shots">
                {files.map((f, i) => (
                  <li key={f.url}>
                    <img src={f.url} alt={`Screenshot ${i + 1}`} />
                    <span>{i === 0 ? "Home" : `Page ${i + 1}`}</span>
                    <button type="button" className="bs-icon-btn" disabled={busy} aria-label={`Remove screenshot ${i + 1}`} onClick={() => setFiles(files.filter((_, k) => k !== i))}>✕</button>
                  </li>
                ))}
              </ol>
            )}
            <label className="bs-field">
              <span className="bs-field-label">Words from your old site, or anything AI should know (optional)</span>
              <textarea className="bs-input" rows={4} value={text} disabled={busy} maxLength={20000} onChange={(e) => setText(e.target.value)}
                placeholder="e.g. paste your About text, prices or opening hours. Or: “we also do weddings now”" />
            </label>
            <div className="bs-row" style={{ gap: 8, alignItems: "center" }}>
              <button type="button" className="bs-btn is-primary" disabled={busy || (!files.length && !text.trim())} onClick={() => void run()}>{busy ? "Rebuilding…" : "✨ Rebuild my site"}</button>
              {busy && <span className="bs-ai-progress" aria-live="polite" style={{ margin: 0 }}><span className="bs-spinner" aria-hidden /> {STEPS[step]}</span>}
            </div>
            {error && <p className="bs-upload-error">{error}</p>}
            <p className="bs-hint">Only your screenshots and words are used; KIKI never visits your old site. Your current design is kept until you choose to use the new one (and you can undo).</p>
          </div>
        ) : (
          <div className="bs-lang-body">
            <p><strong>Here's your site, rebuilt: {result.pages.length} page{result.pages.length === 1 ? "" : "s"}</strong> ({result.pages.map((p) => p.name).join(", ")}). Check the words and swap in your own photos after.</p>
            <div className="bs-rebuild-preview">
              {result.pages.slice(0, 3).map((p) => (
                <figure key={p.id}>
                  <div className="bs-rebuild-thumb" aria-hidden><div style={{ width: 1280, zoom: 0.2 }}><DesignRenderer doc={result} pageId={p.id} editing /></div></div>
                  <figcaption>{p.name}</figcaption>
                </figure>
              ))}
            </div>
            <div className="bs-row" style={{ gap: 8 }}>
              <button type="button" className="bs-btn is-primary" onClick={use}>Use this design</button>
              <button type="button" className="bs-btn" onClick={() => setResult(null)}>Try again</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
