import { parseDocument } from "@kiki-studio/schema";
import { useState } from "react";
import { useEditor, useHost } from "../context";
import { downloadFile, pickTextFile } from "../download";
import type { Device } from "../store";
import { MOD } from "./CommandBar";
import { LivePeople } from "./Live";
import { languageNative, mainLanguage, otherLanguages } from "@kiki-studio/schema";

export function Toolbar() {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const device = useEditor((s) => s.device);
  const preview = useEditor((s) => s.preview);
  const { undo, redo, setPage, setPagesOpen, setDevice, setPreview, load, commit, setTemplatesOpen, showDialog, checkOpen, setCheckOpen, styleOpen, setStyleOpen, setCommandOpen, editComponent, finishComponent, setMapOpen, lang, setLang, setLanguagesOpen, setHistoryOpen, setTestsOpen } = useEditor((s) => s);
  const say = (message: string) => showDialog({ message });
  const { onExportApp } = useHost();
  const [buildingApp, setBuildingApp] = useState(false);

  const exportApp = async () => {
    if (!onExportApp) return;
    setBuildingApp(true);
    try {
      await onExportApp(doc);
    } catch (error) {
      say(`Couldn't build the app.\n\n${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBuildingApp(false);
    }
  };

  // The exporter (and React's server renderer) is only loaded when the user exports
  const exportWith = async (kind: "html" | "json") => {
    const { exportHtml, exportJson, fileNameFor } = await import("@kiki-studio/exporter");
    if (kind === "html") downloadFile(fileNameFor(doc, "html"), exportHtml(doc), "text/html");
    else downloadFile(fileNameFor(doc, "kiki-studio.json"), exportJson(doc), "application/json");
  };

  const openProject = async () => {
    const text = await pickTextFile(".json,application/json");
    if (!text) return;
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      say("That file isn't valid JSON.");
      return;
    }
    const result = parseDocument(data);
    if (!result.success) {
      say("That file isn't a KIKI Studio project.\n\n" + result.error.issues.slice(0, 3).map((i) => `• ${i.path.join(".")}: ${i.message}`).join("\n"));
      return;
    }
    load(result.data);
  };

  return (
    <header className="bs-toolbar">
      <div className="bs-toolbar-group">
        <span className="bs-logo">KIKI Studio</span>
        <input
          className="bs-project-name"
          aria-label="Project name"
          value={doc.name}
          onChange={(e) => {
            const name = e.target.value;
            commit((d) => ({ ...d, name }), "project:name");
          }}
        />
      </div>

      <div className="bs-toolbar-group">
        <select className="bs-input bs-page-select" aria-label="Page" value={pageId} onChange={(e) => (doc.components?.some((c) => c.id === e.target.value) ? editComponent(e.target.value) : doc.pages.some((p) => p.id === pageId) ? setPage(e.target.value) : (finishComponent(), setPage(e.target.value)))}>
          {doc.pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.path})
            </option>
          ))}
          {!!doc.components?.length && (
            <optgroup label="Components (edit the original)">
              {doc.components.map((c) => <option key={c.id} value={c.id}>🧩 {c.name}</option>)}
            </optgroup>
          )}
        </select>
        <button
          type="button"
          className="bs-btn"
          onClick={() => setPagesOpen(true)}
        >
          + Page
        </button>
        <button type="button" className="bs-btn" onClick={() => setMapOpen(true)} title="See all pages as a map; drag to reorder">🗺 Map</button>
        {otherLanguages(doc).length > 0 ? (
          <select className="bs-input bs-lang-select" aria-label="Language being edited" value={lang ?? ""}
            onChange={(e) => (e.target.value === "__manage" ? setLanguagesOpen(true) : setLang(e.target.value || null))}>
            <option value="">🌐 {languageNative(mainLanguage(doc))} (main)</option>
            {otherLanguages(doc).map((c) => <option key={c} value={c}>🌐 {languageNative(c)}</option>)}
            <option value="__manage">Languages…</option>
          </select>
        ) : (
          <button type="button" className="bs-btn" onClick={() => setLanguagesOpen(true)} title="Make the site multilingual">🌐</button>
        )}
        <button type="button" className={`bs-btn${styleOpen ? " is-active" : ""}`} onClick={() => setStyleOpen(!styleOpen)} title="Colors and fonts for the whole site">🎨 Style</button>
        <span className="bs-divider" />
        <button type="button" className={`bs-btn${checkOpen ? " is-active" : ""}`} onClick={() => setCheckOpen(!checkOpen)} title="Check the site for things to fix">✓ Check</button>
        <span className="bs-divider" />
        <button type="button" className="bs-btn" disabled={!canUndo} onClick={undo} title="Undo (⌘Z)">↶</button>
        <button type="button" className="bs-btn" disabled={!canRedo} onClick={redo} title="Redo (⇧⌘Z)">↷</button>
        <button type="button" className="bs-btn" onClick={() => setHistoryOpen(true)} title="History: compare with earlier versions and bring them back">🕘</button>
        <CommentsButton />
        <GuideButton />
        {!!doc.experiments?.length && <button type="button" className="bs-btn" onClick={() => setTestsOpen(true)} title="A/B tests and their results">🧪 {doc.experiments.length}</button>}
        <span className="bs-divider" />
        <div className="bs-segmented" role="group" aria-label="Device">
          {(["desktop", "tablet", "mobile"] as Device[]).map((d) => (
            <button key={d} type="button" className={device === d ? "is-active" : ""} onClick={() => setDevice(d)}>
              {{ desktop: "Desktop", tablet: "Tablet", mobile: "Mobile" }[d]}
            </button>
          ))}
        </div>
        <button type="button" className={`bs-btn${preview ? " is-active" : ""}`} onClick={() => setPreview(!preview)}>
          {preview ? "Edit" : "Preview"}
        </button>
      </div>

      <div className="bs-toolbar-group">
        <LivePeople />
        <button type="button" className="bs-btn bs-search-btn" onClick={() => setCommandOpen(true)} title="Find and do anything by typing">
          ⌕ Search <kbd>{MOD}K</kbd>
        </button>
        <button type="button" className="bs-btn" onClick={() => setTemplatesOpen(true)}>
          ▦ Templates
        </button>
        <button type="button" className="bs-btn" onClick={openProject}>Open</button>
        <button type="button" className="bs-btn" onClick={() => exportWith("json")}>
          Save file
        </button>
        <button
          type="button"
          className={`bs-btn${onExportApp ? "" : " is-primary"}`}
          onClick={() => exportWith("html")}
        >
          Export website
        </button>
        {onExportApp && (
          <button
            type="button"
            className="bs-btn is-primary"
            disabled={buildingApp}
            onClick={exportApp}
            title="Builds a Mac app (.dmg) of this design. The first build takes a few minutes."
          >
            {buildingApp ? "Building app…" : "Export app"}
          </button>
        )}
      </div>
    </header>
  );
}

/** 💬 with the number of open comments (when the host keeps comments). */
function CommentsButton() {
  const { comments: host } = useHost();
  const open = useEditor((s) => s.commentsOpen);
  const setOpen = useEditor((s) => s.setCommentsOpen);
  const count = useEditor((s) => s.comments.filter((c) => !c.parentId && !c.resolvedAt).length);
  if (!host) return null;
  return (
    <button type="button" className={`bs-btn${open ? " is-active" : ""}`} onClick={() => setOpen(!open)}
      title="Comments: notes for your team on any block" aria-label={`Comments (${count} open)`}>💬{count ? ` ${count}` : ""}</button>
  );
}

/** 🧭 The Studio Guide (when the host offers it). */
function GuideButton() {
  const { guide } = useHost();
  const open = useEditor((s) => s.guideOpen);
  const setOpen = useEditor((s) => s.setGuideOpen);
  if (!guide) return null;
  return (
    <button type="button" className={`bs-btn${open ? " is-active" : ""}`} onClick={() => setOpen(!open)}
      title="Studio Guide: ask how to do anything, step by step">🧭 Guide</button>
  );
}
