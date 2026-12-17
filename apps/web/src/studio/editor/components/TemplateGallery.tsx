import { CardButton } from "./fields";
import { useEffect, useMemo, useRef, useState } from "react";
import { DesignRenderer } from "@kiki-studio/renderer";
import { createEmptyDocument, type DesignDocument } from "@kiki-studio/schema";
import type { Template } from "@kiki-studio/templates";
import { useEditor, useHost } from "../context";

const THUMB_WIDTH = 280;
const PAGE_WIDTH = 1280; // thumbnails show the design as it looks on a desktop screen

/** A scaled-down, non-interactive live render of a design. */
function Thumbnail({ doc }: { doc: DesignDocument }) {
  return (
    <div className="bs-thumb" aria-hidden inert>
      <div className="bs-thumb-inner" style={{ width: PAGE_WIDTH, transform: `scale(${THUMB_WIDTH / PAGE_WIDTH})` }}>
        <DesignRenderer doc={doc} editing />
      </div>
    </div>
  );
}

/**
 * A template's card. Its preview is built and drawn only once the card is near the screen, so a gallery of
 * hundreds of designs opens at once and scrolls smoothly.
 */
function TemplateCard({ template, onPick }: { template: Template; onPick: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<DesignDocument | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || doc) return;
    if (!("IntersectionObserver" in window)) { setDoc(template.create()); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); setDoc(template.create()); } }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [template, doc]);
  return (
    <CardButton className="bs-template-card" label={template.name} onClick={onPick}>
      <div ref={ref}>{doc ? <Thumbnail doc={doc} /> : <div className="bs-thumb bs-thumb-wait" aria-hidden />}</div>
      <div className="bs-template-info">
        <strong>{template.name}</strong>
        <span>{template.description}</span>
        <em>{template.category}{doc ? ` · ${doc.pages.length} page${doc.pages.length > 1 ? "s" : ""}` : ""}</em>
      </div>
    </CardButton>
  );
}

export function TemplateGallery({ templates, initialCategory }: { templates: Template[]; initialCategory?: string }) {
  const open = useEditor((s) => s.templatesOpen);
  const setOpen = useEditor((s) => s.setTemplatesOpen);
  const setRebuildOpen = useEditor((s) => s.setRebuildOpen);
  const { ai, onUploadImage } = useHost();
  const replaceDocument = useEditor((s) => s.replaceDocument);
  const first = initialCategory && templates.some((t) => t.category === initialCategory) ? initialCategory : "All";
  const [category, setCategory] = useState<string>(first);

  // The host's chosen category (e.g. their industry) comes first
  const categories = useMemo(() => {
    const all = [...new Set(templates.map((t) => t.category))];
    return first === "All" ? ["All", ...all] : [first, ...all.filter((c) => c !== first), "All"];
  }, [templates, first]);
  // The category on screen; each card builds its preview when it scrolls near (see TemplateCard)
  const shown = useMemo(() => templates.filter((t) => category === "All" || t.category === category), [templates, category]);
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const t of templates) m.set(t.category, (m.get(t.category) ?? 0) + 1); return m; }, [templates]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <div className="bs-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="bs-modal" role="dialog" aria-modal="true" aria-label="Choose a template" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">Start from a template</h2>
            <p className="bs-modal-sub">Pick a layout, then make it yours. Everything stays editable. Changed your mind? Press ⌘Z.</p>
            {ai?.rebuild && onUploadImage && (
              <button type="button" className="bs-btn bs-rebuild-cta" onClick={() => setRebuildOpen(true)}>🔁 Already have a website? Rebuild it here from screenshots</button>
            )}
          </div>
          <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">
            ✕
          </button>
        </header>

        <div className="bs-chips bs-modal-filters">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`bs-chip${category === cat ? " is-active" : ""}`}
              onClick={() => setCategory(cat)}
            >
              {cat} <small className="bs-chip-count">{cat === "All" ? templates.length : counts.get(cat) ?? 0}</small>
            </button>
          ))}
        </div>

        <div className="bs-template-grid">
          {(
            <button type="button" className="bs-template-card" onClick={() => replaceDocument(createEmptyDocument())}>
              <div className="bs-thumb bs-thumb-blank">＋</div>
              <div className="bs-template-info">
                <strong>Blank page</strong>
                <span>Start from scratch</span>
              </div>
            </button>
          )}
          {shown.map((template) => (
            // create() again on pick, so the user gets brand-new IDs, not the preview's
            <TemplateCard key={template.id} template={template} onPick={() => replaceDocument(template.create())} />
          ))}
        </div>
      </div>
    </div>
  );
}
