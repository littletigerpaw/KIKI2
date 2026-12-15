import { memo, useEffect, useMemo, useState, type DragEvent, type ReactElement } from "react";
import type { DesignDocument } from "@kiki-studio/schema";
import { DesignRenderer } from "@kiki-studio/renderer";
import { buildAiPage } from "@kiki-studio/templates";
import { addPage, avoidReserved, changePath, duplicatePage, linkedPaths, movePage, pageTree, removePage, syncMenus, type PageTreeNode } from "@kiki-studio/schema";
import { useEditor, useEditorStore, useHost } from "../context";
import { pageText } from "./AiTools";

const THUMB = 200;
const PAGE_WIDTH = 1280;

/** A page drawn small (only redrawn when the design changes, not while dragging). */
const Thumb = memo(function Thumb({ doc, pageId }: { doc: DesignDocument; pageId: string }) {
  return (
    <div className="bs-thumb-inner" style={{ width: PAGE_WIDTH, transform: `scale(${THUMB / PAGE_WIDTH})` }} aria-hidden>
      <DesignRenderer doc={doc} pageId={pageId} editing />
    </div>
  );
});

type Drop = { pageId: string; where: "before" | "after" | "inside" } | null;

/** 🗺 Site map: every page as a tree by address. Drag to reorder or nest (addresses and links follow). */
export function SiteMap() {
  const open = useEditor((s) => s.mapOpen);
  const setOpen = useEditor((s) => s.setMapOpen);
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const showDialog = useEditor((s) => s.showDialog);
  const setPage = useEditor((s) => s.setPage);
  const finishComponent = useEditor((s) => s.finishComponent);
  const returnPageId = useEditor((s) => s.returnPageId);
  const setPagesOpen = useEditor((s) => s.setPagesOpen);
  const store = useEditorStore();
  const { ai } = useHost();
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const [planning, setPlanning] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".bs-dialog") && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const tree = useMemo(() => (open ? pageTree(doc) : null), [open, doc]);
  const linked = useMemo(() => (open ? linkedPaths(doc) : new Set<string>()), [open, doc]);
  if (!open || !tree) return null;

  const home = doc.pages[0]!;
  const parentIdOf = (id: string, t: PageTreeNode = tree): string | null => {
    for (const c of t.children) {
      if (c.page.id === id) return t.page.id;
      const found = parentIdOf(id, c);
      if (found) return found;
    }
    return null;
  };
  const indexIn = (id: string) => {
    const parent = parentIdOf(id);
    const find = (t: PageTreeNode): PageTreeNode | undefined => (t.page.id === parent ? t : t.children.map(find).find(Boolean));
    return find(tree)?.children.findIndex((c) => c.page.id === id) ?? 0;
  };

  const finishDrop = () => {
    if (dragId && drop && dragId !== drop.pageId) {
      if (drop.where === "inside") {
        const find = (t: PageTreeNode): PageTreeNode | undefined => (t.page.id === drop.pageId ? t : t.children.map(find).find(Boolean));
        commit((d) => movePage(d, dragId, drop.pageId, find(tree)?.children.length ?? 0));
      } else {
        const parent = parentIdOf(drop.pageId);
        if (parent) commit((d) => movePage(d, dragId, parent, indexIn(drop.pageId) + (drop.where === "after" ? 1 : 0)));
      }
    }
    setDragId(null);
    setDrop(null);
  };

  const go = (pageId: string) => {
    if (returnPageId) finishComponent();
    setPage(pageId);
    setOpen(false);
  };
  const rename = (pageId: string, name: string) =>
    showDialog({ message: "Page name (also its menu label)", input: name, okLabel: "Rename", onOk: (value) => {
      const v = value.trim().slice(0, 60);
      if (v) commit((d) => ({ ...d, pages: d.pages.map((p) => (p.id === pageId ? { ...p, name: v } : p)) }));
    } });
  const readdress = (pageId: string, path: string) =>
    showDialog({ message: "The page's address (links to it update automatically)", input: path, okLabel: "Change address", onOk: (value) => {
      const wanted = "/" + value.trim().toLowerCase().replace(/^\/+/, "").replace(/[^a-z0-9/_-]+/g, "-").replace(/\/+$/, "");
      if (wanted !== "/") commit((d) => changePath(d, pageId, wanted));
    } });
  const addSub = (parentId: string) =>
    showDialog({ message: "Name the new page", input: "New page", okLabel: "Add page", onOk: (name) => {
      commit((d) => {
        const r = addPage(d, name.trim().slice(0, 60) || "New page");
        const parent = r.doc.pages.find((p) => p.id === parentId);
        const find = (t: PageTreeNode): PageTreeNode | undefined => (t.page.id === parentId ? t : t.children.map(find).find(Boolean));
        const placed = parent ? movePage(r.doc, r.page.id, parentId, find(pageTree(r.doc))?.children.length ?? 0) : r.doc;
        return avoidReserved(placed, store.getState().reserved);
      });
    } });
  const remove = (pageId: string, name: string) =>
    showDialog({ message: `Delete the page “${name}”? Links to it will be listed in Check. You can undo with ⌘Z.`, okLabel: "Delete page", danger: true,
      onOk: () => commit((d) => removePage(d, pageId)) });
  const updateMenus = () => {
    const menus = Object.values(doc.nodes).filter((n) => n.type === "menu").length;
    if (!menus) return showDialog({ message: "There's no menu on the site yet. Add a Menu block (or a Header section), then try again." });
    showDialog({ message: `Set ${menus === 1 ? "the menu" : `all ${menus} menus`} to match the site map? Top-level pages become menu links and pages under them become drop-downs. Other links (like shop or booking) are kept.`,
      okLabel: "Update menus", onOk: () => commit((d) => syncMenus(d)) });
  };

  const onDragOver = (e: DragEvent, pageId: string, layout: "row" | "column") => {
    if (!dragId || dragId === pageId) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const t = layout === "row" ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    const where = pageId === home.id ? "inside" : t < 0.28 ? "before" : t > 0.72 ? "after" : "inside";
    if (drop?.pageId !== pageId || drop.where !== where) setDrop({ pageId, where });
  };

  const card = (node: PageTreeNode, layout: "row" | "column") => {
    const p = node.page;
    const isHome = p.id === home.id;
    const missing = p.id === doc.notFoundPage;
    const orphan = !isHome && !p.collection && !missing && !linked.has(p.path);
    const d = drop?.pageId === p.id ? drop.where : null;
    return (
      <div
        key={node.page.id}
        className={`bs-map-card${d ? ` is-drop-${d}` : ""}${dragId === p.id ? " is-dragging" : ""} is-${layout}`}
        draggable={!isHome && !p.collection}
        onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", p.id); setDragId(p.id); }}
        onDragEnd={() => { setDragId(null); setDrop(null); }}
        onDragOver={(e) => onDragOver(e, p.id, layout)}
        onDragLeave={() => drop?.pageId === p.id && setDrop(null)}
        onDrop={(e) => { e.preventDefault(); finishDrop(); }}
      >
        <button type="button" className="bs-map-thumb" onClick={() => go(p.id)} title={`Open ${p.name}`} aria-label={`Open ${p.name}`}>
          <Thumb doc={doc} pageId={p.id} />
        </button>
        <div className="bs-map-info">
          <strong title={p.name}>{isHome ? "🏠 " : ""}{p.lock && !isHome ? <span title="Password-protected">🔒 </span> : null}{p.name}</strong>
          <code>{p.path}</code>
          {missing && <span className="bs-map-note" title="Shown for addresses that aren't anything">Not found page</span>}
          {orphan && <span className="bs-map-warn" title="No menu link or button goes to this page">⚠ Not linked anywhere</span>}
        </div>
        <div className="bs-map-actions">
          <button type="button" title="Rename" onClick={() => rename(p.id, p.name)}>✎</button>
          {!isHome && !p.collection && <button type="button" title="Change address" onClick={() => readdress(p.id, p.path)}>/</button>}
          <button type="button" title="Add a page under this one" onClick={() => addSub(p.id)}>＋</button>
          <button type="button" title="Duplicate" onClick={() => commit((x) => duplicatePage(x, p.id).doc)}>⧉</button>
          {!isHome && <button type="button" title="Delete" className="is-danger" onClick={() => remove(p.id, p.name)}>✕</button>}
        </div>
      </div>
    );
  };

  const branch = (node: PageTreeNode): ReactElement => (
    <div className="bs-map-branch" key={node.page.id}>
      {card(node, "column")}
      {node.children.length > 0 && <div className="bs-map-sub">{node.children.map(branch)}</div>}
    </div>
  );

  return (
    <div className="bs-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="bs-modal bs-map" role="dialog" aria-modal="true" aria-label="Site map" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">🗺 Site map</h2>
            <p className="bs-modal-sub">Drag a page beside another to reorder it, or onto it to put it underneath. Addresses and every link update automatically. Click a page to open it.</p>
          </div>
          <div className="bs-row" style={{ gap: 6, alignItems: "flex-start" }}>
            {ai?.sitemap && <button type="button" className={`bs-btn${planning ? " is-active" : ""}`} onClick={() => setPlanning(!planning)}>✨ Plan my site</button>}
            <button type="button" className="bs-btn" onClick={updateMenus}>☰ Update menus to match</button>
            <button type="button" className="bs-btn" onClick={() => { setOpen(false); setPagesOpen(true); }}>＋ Page</button>
            <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
          </div>
        </header>
        {planning && <SitePlanner onDone={() => setPlanning(false)} />}
        <div className="bs-map-canvas">
          <div className="bs-map-home">{card(tree, "row")}</div>
          {tree.children.length > 0 ? (
            <div className="bs-map-top">
              {tree.children.map(branch)}
            </div>
          ) : (
            <p className="bs-hint" style={{ textAlign: "center" }}>Only a home page so far. Add pages with ＋ Page{ai?.sitemap ? " or ✨ Plan my site" : ""}.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** ✨ The AI suggests the pages the site needs; pick some and it builds them all. */
function SitePlanner({ onDone }: { onDone: () => void }) {
  const { ai } = useHost();
  const store = useEditorStore();
  const doc = useEditor((s) => s.doc);
  const [wishes, setWishes] = useState("");
  const [plan, setPlan] = useState<{ name: string; description: string; on: boolean }[]>([]);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  if (!ai?.sitemap) return null;

  const siteText = () => {
    const d = store.getState().doc;
    return `Site: ${d.name}\nPages already: ${d.pages.map((p) => p.name).join(", ")}\n\nHome page:\n${pageText(d, d.pages[0]!.rootId).slice(0, 2500)}`;
  };
  const suggest = async () => {
    setBusy("Thinking about your site…");
    setError(undefined);
    try {
      const out = await ai.sitemap!(wishes, siteText());
      const have = new Set(doc.pages.map((p) => p.name.toLowerCase()));
      setPlan(out.pages.map((p) => ({ ...p, on: !have.has(p.name.toLowerCase()) })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI planning isn't available right now");
    } finally {
      setBusy(undefined);
    }
  };
  const build = async () => {
    const chosen = plan.filter((p) => p.on);
    if (!chosen.length || !ai.page) return;
    setError(undefined);
    const failed: string[] = [];
    for (let i = 0; i < chosen.length; i++) {
      const p = chosen[i]!;
      setBusy(`Building ${i + 1} of ${chosen.length}: ${p.name}…`);
      try {
        const pagePlan = await ai.page(`${p.name}: ${p.description}`, siteText());
        const s = store.getState();
        const { page, nodes } = buildAiPage(s.doc, { ...pagePlan, name: p.name });
        s.commit((d) => avoidReserved({ ...d, pages: [...d.pages, page], nodes: { ...d.nodes, ...nodes } }, s.reserved));
      } catch {
        failed.push(p.name);
      }
    }
    setBusy(undefined);
    setPlan([]);
    if (failed.length) setError(`Couldn't build: ${failed.join(", ")}. Try those again or add them with ＋ Page.`);
    else {
      onDone();
      store.getState().showDialog({ message: `Built ${chosen.length} page${chosen.length === 1 ? "" : "s"}. Want your menu to list them? Use ☰ Update menus to match.` });
    }
  };

  return (
    <div className="bs-ai-page">
      <label className="bs-field-label" htmlFor="bs-plan-wishes">✨ What should the site cover? (optional)</label>
      <div className="bs-row" style={{ gap: 8 }}>
        <input id="bs-plan-wishes" className="bs-input" style={{ flex: 1 }} value={wishes} disabled={!!busy} maxLength={600}
          placeholder="e.g. We also do weddings and want people to book consultations"
          onChange={(e) => setWishes(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void suggest()} />
        <button type="button" className="bs-btn is-primary" disabled={!!busy} onClick={() => void suggest()}>Suggest pages</button>
      </div>
      {plan.length > 0 && !busy && (
        <>
          <ul className="bs-plan">
            {plan.map((p, i) => (
              <li key={i}>
                <label>
                  <input type="checkbox" checked={p.on} onChange={(e) => setPlan(plan.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} />
                  <span><strong>{p.name}</strong><em>{p.description}</em></span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" className="bs-btn is-primary" disabled={!plan.some((p) => p.on) || !ai.page} onClick={() => void build()}>
            Build {plan.filter((p) => p.on).length} page{plan.filter((p) => p.on).length === 1 ? "" : "s"} with AI
          </button>
        </>
      )}
      {busy && <p className="bs-ai-progress" aria-live="polite"><span className="bs-spinner" aria-hidden /> {busy}</p>}
      {error && <p className="bs-upload-error">{error}</p>}
    </div>
  );
}
