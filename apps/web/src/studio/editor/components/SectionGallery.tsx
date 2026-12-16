import { CardButton } from "./fields";
import { useEffect, useMemo, useState } from "react";
import { DesignRenderer } from "@kiki-studio/renderer";
import type { DesignDocument } from "@kiki-studio/schema";
import { cloneFragment, type Fragment } from "@kiki-studio/schema";
import { blocks, paletteFor, sectionCategories, sectionPresets, specToNodes, type SectionPreset } from "@kiki-studio/templates";
import { useEditor, useHost } from "../context";
import { saveLocal } from "../saved";

const THUMB_WIDTH = 280;
const PAGE_WIDTH = 1280;

/** A one-section document, for a preview thumbnail. */
function previewDoc(doc: DesignDocument, preset: SectionPreset, pageId: string): DesignDocument {
  const { rootId, nodes } = specToNodes(preset.build(paletteFor(doc, pageId), doc.name || "Your business"));
  return { ...doc, pages: [{ id: "preview", name: preset.name, path: "/", rootId }], nodes };
}

/** A one-section document for a saved section's preview. */
function fragmentDoc(doc: DesignDocument, fragment: Fragment): DesignDocument {
  return { ...doc, pages: [{ id: "preview", name: "Saved", path: "/", rootId: fragment.rootId }], nodes: fragment.nodes };
}

/** "Add section": ready-made sections in the page's own colors and font. */
export function SectionGallery() {
  const open = useEditor((s) => s.sectionsOpen);
  const setOpen = useEditor((s) => s.setSectionsOpen);
  const insertSection = useEditor((s) => s.insertSection);
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const saved = useEditor((s) => s.saved);
  const setSaved = useEditor((s) => s.setSaved);
  const showDialog = useEditor((s) => s.showDialog);
  const { onDeleteSection, ai } = useHost();
  const [category, setCategory] = useState<string>(saved.length ? "Saved by you" : "All");

  // Previews follow the current colors and font; built only while the gallery is open
  const previews = useMemo(
    () => (open ? sectionPresets.map((preset) => ({ preset, doc: previewDoc(doc, preset, pageId) })) : []),
    [open, doc, pageId],
  );
  const shown = category === "Saved by you" ? [] : previews.filter((x) => category === "All" || x.preset.category === category);
  const savedPreviews = useMemo(
    () => (open && (category === "Saved by you" || category === "All") ? saved.map((x) => ({ saved: x, doc: fragmentDoc(doc, x.fragment) })) : []),
    [open, category, saved, doc],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const addSaved = (fragment: Fragment) => {
    const fresh = cloneFragment(fragment);
    insertSection(fresh.rootId, fresh.nodes);
  };
  const removeSaved = (id: string, name: string) =>
    showDialog({ message: `Delete the saved section "${name}"? Pages that already use it keep their copy.`, okLabel: "Delete", danger: true, onOk: async () => {
      try {
        if (onDeleteSection) await onDeleteSection(id);
        const next = saved.filter((x) => x.id !== id);
        setSaved(next);
        if (!onDeleteSection) saveLocal(next);
      } catch (e) {
        showDialog({ message: e instanceof Error ? e.message : "Couldn't delete it" });
      }
    } });

  // ✨ An About section written by AI from what the owner says, in the page's own look
  const writeAbout = () =>
    showDialog({
      message: "✨ Tell us about your business: what you do, who it's for, how you started, what makes you different. A few words is fine.",
      input: "", okLabel: "Write it",
      onOk: async (notes) => {
        if (!ai) return;
        setOpen(false);
        showDialog({ message: "✨ Writing your About section… this takes a few seconds." });
        try {
          const copy = await ai.about(notes);
          const c = paletteFor(doc, pageId);
          const story = blocks.textBlock(c, { eyebrow: "About us", title: copy.headline, paragraphs: [copy.intro, ...copy.story].filter(Boolean) });
          const first = specToNodes(story);
          insertSection(first.rootId, first.nodes);
          if (copy.values.length) {
            const values = specToNodes(blocks.features(c, { title: "What we stand for", items: copy.values.slice(0, 4).map((v) => ({ title: v.title, text: v.text })), bg: c.surface }));
            insertSection(values.rootId, values.nodes);
          }
          showDialog(null);
        } catch (e) {
          showDialog({ message: e instanceof Error ? e.message : "AI writing help isn't available right now" });
        }
      },
    });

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
          <div className="bs-row" style={{ alignItems: "center" }}>
            {ai && <button type="button" className="bs-btn is-primary" onClick={writeAbout}>✨ Write an About section for me</button>}
            <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
          </div>
        </header>
        <div className="bs-chips bs-modal-filters">
          {[...(saved.length ? ["Saved by you"] : []), "All", ...sectionCategories].map((cat) => (
            <button key={cat} type="button" className={`bs-chip${category === cat ? " is-active" : ""}`} onClick={() => setCategory(cat)}>
              {cat}
            </button>
          ))}
        </div>
        <div className="bs-template-grid">
          {savedPreviews.map(({ saved: x, doc: preview }) => (
            <div key={x.id} className="bs-template-card bs-saved-card">
              <button type="button" className="bs-saved-pick" onClick={() => addSaved(x.fragment)}>
                <div className="bs-thumb bs-thumb-section" aria-hidden inert>
                  <div className="bs-thumb-inner" style={{ width: PAGE_WIDTH, transform: `scale(${THUMB_WIDTH / PAGE_WIDTH})` }}>
                    <DesignRenderer doc={preview} editing />
                  </div>
                </div>
                <div className="bs-template-info"><strong>{x.name}</strong><em>Saved by you</em></div>
              </button>
              <button type="button" className="bs-saved-delete" title="Delete this saved section" onClick={() => removeSaved(x.id, x.name)}>✕</button>
            </div>
          ))}
          {shown.map(({ preset, doc: preview }) => (
            <CardButton key={preset.id} className="bs-template-card" label={preset.name} onClick={() => add(preset)}>
              <div className="bs-thumb bs-thumb-section" aria-hidden inert>
                <div className="bs-thumb-inner" style={{ width: PAGE_WIDTH, transform: `scale(${THUMB_WIDTH / PAGE_WIDTH})` }}>
                  <DesignRenderer doc={preview} editing />
                </div>
              </div>
              <div className="bs-template-info">
                <strong>{preset.name}</strong>
                <em>{preset.category}</em>
              </div>
            </CardButton>
          ))}
        </div>
      </div>
    </div>
  );
}
