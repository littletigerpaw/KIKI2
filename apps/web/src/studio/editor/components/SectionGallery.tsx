import { useEffect, useMemo, useState } from "react";
import { DesignRenderer } from "@kiki-studio/renderer";
import type { DesignDocument } from "@kiki-studio/schema";
import { paletteFor, sectionCategories, sectionPresets, specToNodes, type SectionPreset } from "@kiki-studio/templates";
import { useEditor } from "../context";

const THUMB_WIDTH = 280;
const PAGE_WIDTH = 1280;

/** A one-section document, for a preview thumbnail. */
function previewDoc(doc: DesignDocument, preset: SectionPreset, pageId: string): DesignDocument {
  const { rootId, nodes } = specToNodes(preset.build(paletteFor(doc, pageId), doc.name || "Your business"));
  return { ...doc, pages: [{ id: "preview", name: preset.name, path: "/", rootId }], nodes };
}

/** "Add section": ready-made sections in the page's own colors and font. */
export function SectionGallery() {
  const open = useEditor((s) => s.sectionsOpen);
  const setOpen = useEditor((s) => s.setSectionsOpen);
  const insertSection = useEditor((s) => s.insertSection);
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const [category, setCategory] = useState<string>("All");

  // Previews follow the current colors and font; built only while the gallery is open
  const previews = useMemo(
    () => (open ? sectionPresets.map((preset) => ({ preset, doc: previewDoc(doc, preset, pageId) })) : []),
    [open, doc, pageId],
  );
  const shown = previews.filter((x) => category === "All" || x.preset.category === category);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const add = (preset: SectionPreset) => {
    // Build again so the section gets brand-new IDs
    const { rootId, nodes } = specToNodes(preset.build(paletteFor(doc, pageId), doc.name || "Your business"));
    insertSection(rootId, nodes);
  };

  return (
    <div className="bs-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="bs-modal" role="dialog" aria-modal="true" aria-label="Add a section" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">Add a section</h2>
            <p className="bs-modal-sub">Ready-made sections in your colors and font. It goes after the section you selected. Everything stays editable.</p>
          </div>
          <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        <div className="bs-chips bs-modal-filters">
          {["All", ...sectionCategories].map((cat) => (
            <button key={cat} type="button" className={`bs-chip${category === cat ? " is-active" : ""}`} onClick={() => setCategory(cat)}>
              {cat}
            </button>
          ))}
        </div>
        <div className="bs-template-grid">
          {shown.map(({ preset, doc: preview }) => (
            <button key={preset.id} type="button" className="bs-template-card" onClick={() => add(preset)}>
              <div className="bs-thumb bs-thumb-section" aria-hidden>
                <div className="bs-thumb-inner" style={{ width: PAGE_WIDTH, transform: `scale(${THUMB_WIDTH / PAGE_WIDTH})` }}>
                  <DesignRenderer doc={preview} editing />
                </div>
              </div>
              <div className="bs-template-info">
                <strong>{preset.name}</strong>
                <em>{preset.category}</em>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
