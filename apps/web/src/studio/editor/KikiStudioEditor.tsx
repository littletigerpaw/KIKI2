import { CommentsPanel, CommentsSync } from "./components/Comments";
import { FindReplace } from "./components/FindReplace";
import { GuideBubble, GuidePanel } from "./components/Guide";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createEmptyDocument, type DesignDocument } from "@kiki-studio/schema";
import { templates as defaultTemplates, type Template } from "@kiki-studio/templates";
import { EditorContext, HostContext, type HostFeatures } from "./context";
import { createEditorStore } from "./store";
import { Toolbar } from "./components/Toolbar";
import { Palette } from "./components/Palette";
import { Layers } from "./components/Layers";
import { Canvas } from "./components/Canvas";
import { Inspector } from "./components/Inspector";
import { TemplateGallery } from "./components/TemplateGallery";
import { SectionGallery } from "./components/SectionGallery";
import { PageGallery } from "./components/PageGallery";
import { Dialog } from "./components/Dialog";
import { CheckPanel } from "./components/CheckPanel";
import { StylePanel } from "./components/StylePanel";
import { CommandBar } from "./components/CommandBar";
import { ComponentBanner, ComponentsPanel, ItemPageBanner } from "./components/ComponentsPanel";
import { SiteMap } from "./components/SiteMap";
import { LanguageBanner, LanguagesPanel } from "./components/Languages";
import { HistoryPanel } from "./components/History";
import { TestsPanel } from "./components/ABTests";
import { RebuildDialog } from "./components/Rebuild";
import { PeerSelections, useLive } from "./components/Live";
import { MediaLibrary } from "./components/MediaLibrary";
import { ContentPanel } from "./components/ContentPanel";
import { loadLocal } from "./saved";
import "./editor.css";

export interface KikiStudioEditorProps extends HostFeatures {
  /** The design to start with. Defaults to an empty project. */
  initialDocument?: DesignDocument;
  /** Called whenever the design changes, so the host app can save it anywhere. */
  onChange?: (doc: DesignDocument) => void;
  /** Templates offered in the gallery. Defaults to KIKI Studio's 20 built-in templates. */
  templates?: Template[];
  /** The gallery opens on this category (e.g. the business's industry), listed first. */
  templateCategory?: string;
  /** Open the template gallery as soon as the editor appears (great for new users). */
  openTemplatesOnStart?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * The complete no-code studio as ONE component.
 * Any React app can embed it:  <KikiStudioEditor initialDocument={doc} onChange={save} />
 */
export function KikiStudioEditor({
  initialDocument,
  onChange,
  templates = defaultTemplates,
  openTemplatesOnStart = false,
  templateCategory,
  className,
  style,
  ...host
}: KikiStudioEditorProps) {
  const { savedSections, onSaveSection, knownPaths } = host;
  const [store] = useState(() => {
    const s = createEditorStore(initialDocument ?? createEmptyDocument());
    if (openTemplatesOnStart) s.getState().setTemplatesOpen(true);
    return s;
  });
  const rootRef = useRef<HTMLDivElement>(null);
  // Saved sections: the host's, or this browser's
  useEffect(() => {
    store.getState().setSaved(onSaveSection ? savedSections ?? [] : loadLocal());
  }, [store, savedSections, onSaveSection]);
  useEffect(() => { store.setState({ reserved: knownPaths ?? [] }); }, [store, knownPaths]);
  useLive(store, host.live);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Tell the host app about document changes
  useEffect(
    () =>
      store.subscribe((state, prev) => {
        if (state.doc !== prev.doc) onChangeRef.current?.(state.doc);
      }),
    [store],
  );

  // Keyboard shortcuts (ignored while typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const active = document.activeElement;
      const inEditor = !active || active === document.body || rootRef.current?.contains(active);
      const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement;
      const s = store.getState();
      const mod0 = e.metaKey || e.ctrlKey;
      // ⌘K opens the command bar from anywhere in the editor, even while typing
      if (mod0 && e.key.toLowerCase() === "k" && inEditor && !s.dialog) {
        e.preventDefault();
        s.setCommandOpen(!s.commandOpen);
        return;
      }
      if (mod0 && e.shiftKey && e.code === "KeyF" && inEditor && !s.dialog) {
        e.preventDefault();
        s.setFindOpen(true);
        return;
      }
      if (s.findOpen || s.commandOpen || s.pagesOpen || s.mapOpen || s.languagesOpen || s.historyOpen || s.testsOpen || s.rebuildOpen || s.mediaOpen || s.contentOpen) return;
      if (!inEditor || typing || s.templatesOpen || s.sectionsOpen || s.dialog || (active as HTMLElement | null)?.isContentEditable) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        s.redo();
      } else if (mod && e.altKey && e.code === "KeyC" && s.selectedId) {
        e.preventDefault();
        s.copyStyle();
      } else if (mod && e.altKey && e.code === "KeyV" && s.styleClip) {
        e.preventDefault();
        s.pasteStyle("one");
      } else if (mod && e.key.toLowerCase() === "c" && s.selectedId && !window.getSelection()?.toString()) {
        e.preventDefault();
        s.copySelected();
      } else if (mod && e.key.toLowerCase() === "v" && s.clipboard) {
        e.preventDefault();
        s.paste();
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        s.duplicateSelected();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        s.deleteSelected();
      } else if (e.key === "Escape") {
        s.select(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store]);

  return (
    <EditorContext.Provider value={store}>
      <HostContext.Provider value={host}>
        <div ref={rootRef} className={`bs-editor${className ? ` ${className}` : ""}`} style={style}>
          <Toolbar />
          <div className="bs-workspace">
            <aside className="bs-panel bs-left">
              <button type="button" className="bs-add-section" onClick={() => store.getState().setSectionsOpen(true)}>
                ＋ Add section
              </button>
              <button type="button" className="bs-btn bs-media-open" onClick={() => store.getState().openContent()}>🗂 Content (lists)</button>
              {host.media && (
                <button type="button" className="bs-btn bs-media-open" onClick={() => store.getState().openMedia()}>🖼 Media library</button>
              )}
              <h2 className="bs-panel-title">Blocks</h2>
              <Palette />
              <h2 className="bs-panel-title">Components</h2>
              <ComponentsPanel />
              <h2 className="bs-panel-title">Layers</h2>
              <Layers />
            </aside>
            <div className="bs-canvas-wrap">
              <PeerSelections />
              <ComponentBanner />
              <ItemPageBanner />
              <LanguageBanner />
              <Canvas />
              <GuideBubble />
            </div>
            <CheckPanel />
            <aside className="bs-panel bs-right">
              <Inspector />
            </aside>
            <StylePanel />
            <CommentsPanel />
            <GuidePanel />
          </div>
          <CommentsSync />
          <TemplateGallery templates={templates} initialCategory={templateCategory} />
          <SectionGallery />
          <SiteMap />
          <LanguagesPanel />
          <HistoryPanel />
          <FindReplace />
          <TestsPanel />
          <RebuildDialog />
          <MediaLibrary />
          <ContentPanel />
          <PageGallery />
          <CommandBar templatesAvailable={templates.length > 0} />
          <Dialog />
        </div>
      </HostContext.Provider>
    </EditorContext.Provider>
  );
}
