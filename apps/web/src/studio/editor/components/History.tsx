import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { DesignRenderer } from "@kiki-studio/renderer";
import { diffDocuments, parseDocument, restorePage, type Change, type DesignDocument } from "@kiki-studio/schema";
import { useEditor, useHost, type VersionInfo } from "../context";

const PAGE_WIDTH = 1280;
const LOCAL = (docId: string) => `kiki-studio:checkpoints:${docId}`;
type LocalCheckpoint = VersionInfo & { doc: DesignDocument };

function loadLocalCheckpoints(docId: string): LocalCheckpoint[] {
  try {
    const list = JSON.parse(localStorage.getItem(LOCAL(docId)) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function saveLocalCheckpoints(docId: string, list: LocalCheckpoint[]) {
  try {
    localStorage.setItem(LOCAL(docId), JSON.stringify(list.slice(0, 10)));
  } catch {
    throw new Error("This browser is out of room for more saved versions. Delete an older one first.");
  }
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const ICON: Record<Change["kind"], string> = { added: "＋", removed: "−", words: "✎", style: "🎨", settings: "⚙", moved: "↕", page: "📄", site: "★" };

/** Outlines for changed blocks: new (green), changed (amber), moved (blue); removed (red) on the older side. */
function highlightCss(ids: { added: string[]; changed: string[]; moved: string[]; removed: string[] }, scope: string): string {
  const sel = (list: string[]) => list.map((id) => `${scope} [data-ks="${id.replace(/[^a-zA-Z0-9_-]/g, "")}"]`).join(",");
  const rule = (list: string[], color: string) => (list.length ? `${sel(list)}{outline:3px solid ${color}!important;outline-offset:-3px;box-shadow:inset 0 0 0 9999px ${color}14!important}` : "");
  return rule(ids.added, "#22c55e") + rule(ids.changed, "#f59e0b") + rule(ids.moved, "#3b82f6") + rule(ids.removed, "#ef4444");
}

/** 🕘 History: published versions and saved checkpoints, compared with what you're editing now. */
export function HistoryPanel() {
  const open = useEditor((s) => s.historyOpen);
  const setOpen = useEditor((s) => s.setHistoryOpen);
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const replaceDocument = useEditor((s) => s.replaceDocument);
  const commit = useEditor((s) => s.commit);
  const setPage = useEditor((s) => s.setPage);
  const showDialog = useEditor((s) => s.showDialog);
  const { versions } = useHost();
  const [list, setList] = useState<VersionInfo[] | null>(null);
  const [error, setError] = useState<string>();
  const [picked, setPicked] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Record<string, DesignDocument>>({});
  const [page, setPageShown] = useState<string>(pageId);
  const [mode, setMode] = useState<"slider" | "side">("slider");
  const [marks, setMarks] = useState(true);
  const [split, setSplit] = useState(50);
  const [width, setWidth] = useState(800);
  const area = useRef<HTMLDivElement>(null);

  const refresh = async () => {
    setError(undefined);
    try {
      setList(versions ? await versions.list() : loadLocalCheckpoints(doc.id).map(({ doc: _d, ...v }) => v));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the history");
      setList([]);
    }
  };
  useEffect(() => {
    if (!open) return;
    setPageShown(pageId);
    void refresh();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".bs-dialog") && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pick the newest version once the list arrives
  useEffect(() => { if (list?.length && !picked) setPicked(list[0]!.id); }, [list, picked]);
  // Load the picked version's design
  useEffect(() => {
    if (!open || !picked || loaded[picked]) return;
    (async () => {
      try {
        const raw = versions ? await versions.load(picked) : loadLocalCheckpoints(doc.id).find((c) => c.id === picked)?.doc;
        const parsed = parseDocument(raw);
        if (!parsed.success) throw new Error("That version can't be opened in this editor");
        setLoaded((l) => ({ ...l, [picked]: parsed.data }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't open that version");
      }
    })();
  }, [open, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  // The compare area's width, to draw pages to fit
  useEffect(() => {
    if (!open || !area.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(area.current);
    return () => ro.disconnect();
  }, [open, picked]);

  const older = picked ? loaded[picked] : undefined;
  const changes = useMemo(() => (older ? diffDocuments(older, doc) : []), [older, doc]);
  const pages = useMemo(() => {
    const all = [...doc.pages];
    for (const p of older?.pages ?? []) if (!all.some((x) => x.id === p.id)) all.push({ ...p, name: `${p.name} (deleted since)` });
    return all;
  }, [doc, older]);
  const ids = useMemo(() => {
    const out = { added: [] as string[], changed: [] as string[], moved: [] as string[], removed: [] as string[] };
    for (const c of changes) {
      if (!c.nodeId || c.pageId !== page) continue;
      (c.kind === "added" ? out.added : c.kind === "moved" ? out.moved : out.changed).push(c.nodeId);
    }
    const oldPage = older?.pages.find((p) => p.id === page);
    if (older && oldPage) {
      const walk = (id: string) => { const n = older.nodes[id]; if (!n) return; if (!doc.nodes[id]) out.removed.push(id); else n.children.forEach(walk); };
      walk(oldPage.rootId);
    }
    return out;
  }, [changes, older, doc, page, ]);

  if (!open) return null;

  const saveCheckpoint = () => showDialog({
    message: "Name this version (e.g. “Before the new menu”). You can always compare with it or bring it back.",
    input: `Saved ${new Date().toLocaleDateString()}`, okLabel: "Save version",
    onOk: async (label) => {
      try {
        if (versions?.checkpoint) await versions.checkpoint(label.slice(0, 80), doc);
        else {
          const item: LocalCheckpoint = { id: `local_${Date.now().toString(36)}`, createdAt: new Date().toISOString(), kind: "checkpoint", label: label.slice(0, 80), doc };
          saveLocalCheckpoints(doc.id, [item, ...loadLocalCheckpoints(doc.id)]);
        }
        setPicked(null);
        await refresh();
      } catch (e) {
        showDialog({ message: e instanceof Error ? e.message : "Couldn't save the version" });
      }
    },
  });
  const restoreAll = () => older && showDialog({
    message: "Bring back this whole version? It replaces what you're editing now (you can undo with ⌘Z). Visitors see no change until you publish.",
    okLabel: "Bring it back", onOk: () => { replaceDocument(older); setOpen(false); },
  });
  const restoreThis = () => {
    if (!older) return;
    const name = older.pages.find((p) => p.id === page)?.name;
    showDialog({
      message: `Bring back the page “${name}” as it was? The rest of the site stays as it is now (undo with ⌘Z).`, okLabel: "Bring back this page",
      onOk: () => {
        let restored: string | null = null;
        commit((d) => { const r = restorePage(d, older, page); restored = r?.pageId ?? null; return r?.doc ?? d; });
        if (restored) setPage(restored);
        setOpen(false);
      },
    });
  };

  const scale = Math.min(1, (mode === "side" ? (width - 12) / 2 : width) / PAGE_WIDTH);
  const render = (d: DesignDocument | undefined, scope: string, label: string) => {
    const exists = d?.pages.some((p) => p.id === page);
    return (
      <div className={`bs-compare-pane ${scope}`} style={{ width: PAGE_WIDTH * scale }}>
        <span className="bs-compare-tag">{label}</span>
        {d && exists ? (
          <div style={{ width: PAGE_WIDTH, zoom: scale }}>
            <DesignRenderer doc={d} pageId={page} editing />
          </div>
        ) : (
          <p className="bs-compare-none">{d ? "This page didn't exist in this version" : "Loading…"}</p>
        )}
      </div>
    );
  };
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (mode !== "slider" || (e.type === "pointermove" && e.buttons !== 1)) return;
    const r = e.currentTarget.getBoundingClientRect();
    setSplit(Math.max(0, Math.min(100, ((e.clientX - r.left) / Math.min(r.width, PAGE_WIDTH * scale)) * 100)));
  };
  const pageChanges = changes.filter((c) => !c.pageId || c.pageId === page);
  const otherPages = changes.filter((c) => c.pageId && c.pageId !== page).length;

  return (
    <div className="bs-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="bs-modal bs-history" role="dialog" aria-modal="true" aria-label="History" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">🕘 History</h2>
            <p className="bs-modal-sub">Compare what you're editing now with any published or saved version, then bring back a page or the whole site.</p>
          </div>
          <div className="bs-row" style={{ gap: 6, alignItems: "flex-start" }}>
            <button type="button" className="bs-btn is-primary" onClick={saveCheckpoint}>＋ Save a version</button>
            <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
          </div>
        </header>
        <div className="bs-history-body">
          <ul className="bs-history-list" aria-label="Versions">
            {list === null && <li className="bs-hint">Loading…</li>}
            {list?.length === 0 && <li className="bs-hint">Nothing kept yet. Each publish is kept here, and you can ＋ Save a version any time{versions ? "" : " (kept in this browser)"}.</li>}
            {list?.map((v) => (
              <li key={v.id}>
                <button type="button" className={`bs-history-item${picked === v.id ? " is-active" : ""}`} onClick={() => setPicked(v.id)} aria-pressed={picked === v.id}>
                  <strong>{v.kind === "checkpoint" ? `★ ${v.label ?? "Saved version"}` : "Published"}{v.live && <span className="bs-history-live">Live</span>}</strong>
                  <em>{when(v.createdAt)}{v.by ? ` · ${v.by}` : ""}</em>
                </button>
              </li>
            ))}
          </ul>
          <div className="bs-history-main">
            {error && <p className="bs-upload-error">{error}</p>}
            {picked && (
              <>
                <div className="bs-history-tools">
                  <select className="bs-input" aria-label="Page" value={page} onChange={(e) => setPageShown(e.target.value)} style={{ width: "auto" }}>
                    {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <div className="bs-segmented" role="group" aria-label="Compare as">
                    <button type="button" className={mode === "slider" ? "is-active" : ""} onClick={() => setMode("slider")}>Slider</button>
                    <button type="button" className={mode === "side" ? "is-active" : ""} onClick={() => setMode("side")}>Side by side</button>
                  </div>
                  <label className="bs-check-inline"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} /> Highlight changes</label>
                  {mode === "slider" && <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="Before and after slider" style={{ flex: 1, minWidth: 80 }} />}
                </div>
                {marks && <style>{highlightCss({ ...ids, removed: [] }, ".bs-compare-now") + highlightCss({ added: [], changed: [], moved: [], removed: ids.removed }, ".bs-compare-then")}</style>}
                <div ref={area} className={`bs-compare is-${mode}`} onPointerDown={drag} onPointerMove={drag}>
                  {mode === "side" ? (
                    <div className="bs-compare-row">{render(older, "bs-compare-then", "Then")}{render(doc, "bs-compare-now", "Now")}</div>
                  ) : (
                    <div className="bs-compare-stack" style={{ width: PAGE_WIDTH * scale }}>
                      {render(doc, "bs-compare-now", "Now")}
                      <div className="bs-compare-over" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>{render(older, "bs-compare-then", "Then")}</div>
                      <div className="bs-compare-handle" style={{ left: `${split}%` }} aria-hidden><i>⇔</i></div>
                    </div>
                  )}
                </div>
                <div className="bs-history-foot">
                  <div className="bs-history-changes">
                    <strong>{changes.length === 0 ? "No differences: this version is the same as now." : `${changes.length} change${changes.length === 1 ? "" : "s"} since this version`}</strong>
                    {marks && changes.length > 0 && <span className="bs-hint" style={{ margin: 0 }}> · <b style={{ color: "#22c55e" }}>■</b> new <b style={{ color: "#f59e0b" }}>■</b> changed <b style={{ color: "#3b82f6" }}>■</b> moved <b style={{ color: "#ef4444" }}>■</b> removed (on Then)</span>}
                    <ul>
                      {pageChanges.slice(0, 60).map((c, i) => <li key={i}><span aria-hidden>{ICON[c.kind]}</span> {c.text}</li>)}
                      {otherPages > 0 && <li className="bs-hint">…and {otherPages} change{otherPages === 1 ? "" : "s"} on other pages (pick a page above)</li>}
                    </ul>
                  </div>
                  <div className="bs-history-actions">
                    <button type="button" className="bs-btn" disabled={!older?.pages.some((p) => p.id === page)} onClick={restoreThis}>Bring back this page</button>
                    <button type="button" className="bs-btn is-primary" disabled={!older} onClick={restoreAll}>Bring back this whole version</button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
