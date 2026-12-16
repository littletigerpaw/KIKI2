import { useEffect, useMemo, useRef, useState } from "react";
import { findText, pageOrComponent, replaceText, type DesignDocument, type FindOptions, type TextMatch } from "@kiki-studio/schema";
import { useEditor } from "../context";

/** Which page (or component, or list) each block sits on, for grouping results and "Show me". */
function placesOf(doc: DesignDocument): Map<string, { pageId: string; name: string }> {
  const out = new Map<string, { pageId: string; name: string }>();
  const walk = (id: string, place: { pageId: string; name: string }) => {
    const n = doc.nodes[id];
    if (!n || out.has(id)) return;
    out.set(id, place);
    n.children.forEach((c) => walk(c, place));
    if (n.type === "collection") walk(n.props.templateId, place);
  };
  for (const p of doc.pages) walk(p.rootId, { pageId: p.id, name: p.name });
  for (const c of doc.components ?? []) walk(c.rootId, { pageId: c.id, name: `🧩 ${c.name}` });
  return out;
}

/** Find and replace words (and, if asked, links) across the whole site, in one undo step. */
export function FindReplace() {
  const open = useEditor((s) => s.findOpen);
  const setOpen = useEditor((s) => s.setFindOpen);
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const setPage = useEditor((s) => s.setPage);
  const select = useEditor((s) => s.select);
  const openContent = useEditor((s) => s.openContent);
  const lang = useEditor((s) => s.lang);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [opts, setOpts] = useState<FindOptions>({});
  const [done, setDone] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDone("");
    setTimeout(() => input.current?.select(), 0);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".bs-dialog") && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const matches = useMemo(() => (open && query ? findText(doc, query, opts, 300) : []), [open, doc, query, opts]);
  const places = useMemo(() => (open ? placesOf(doc) : new Map()), [open, doc]);
  if (!open) return null;
  const total = matches.reduce((n, m) => n + m.count, 0);

  const where = (m: TextMatch): string => {
    if (m.where === "page") return doc.pages.find((p) => p.id === m.id)?.name ?? "";
    if (m.where === "item") return "🗂 Content lists";
    return places.get(m.id)?.name ?? "Not on a page";
  };
  const show = (m: TextMatch) => {
    if (m.where === "item") { setOpen(false); openContent(); return; }
    const pageId = m.where === "page" ? m.id : places.get(m.id)?.pageId;
    if (pageId && pageOrComponent(doc, pageId)) setPage(pageId);
    if (m.where === "node") setTimeout(() => select(m.id), 0);
    setOpen(false);
  };
  const replaceAll = (only?: TextMatch[]) => {
    let count = 0;
    commit((d) => { const r = replaceText(d, query, replacement, opts, only); count = r.count; return r.doc; });
    setDone(count ? `Replaced ${count} time${count === 1 ? "" : "s"} (⌘Z to undo)` : "Nothing to replace");
  };
  const highlight = (text: string) => {
    const i = opts.matchCase ? text.indexOf(query) : text.toLowerCase().indexOf(query.toLowerCase());
    if (i < 0) return <span>{text.slice(0, 120)}</span>;
    const start = Math.max(0, i - 40);
    return <span>{start > 0 ? "…" : ""}{text.slice(start, i)}<mark>{text.slice(i, i + query.length)}</mark>{text.slice(i + query.length, i + query.length + 70)}{i + query.length + 70 < text.length ? "…" : ""}</span>;
  };

  return (
    <div className="bs-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="bs-modal bs-find" role="dialog" aria-modal="true" aria-label="Find and replace" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">🔎 Find and replace</h2>
            <p className="bs-modal-sub">Every page, list and pop-up at once: a new phone number, price or opening hours.{lang ? " Changes the main language; translations keep their own words." : ""}</p>
          </div>
          <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        <form className="bs-find-form" onSubmit={(e) => { e.preventDefault(); if (matches.length) replaceAll(); }}>
          <div className="bs-row">
            <label className="bs-field"><span className="bs-field-label">Find</span>
              <input ref={input} className="bs-input" value={query} maxLength={200} placeholder="(555) 123-4567" onChange={(e) => { setQuery(e.target.value); setDone(""); }} />
            </label>
            <label className="bs-field"><span className="bs-field-label">Replace with</span>
              <input className="bs-input" value={replacement} maxLength={500} placeholder="(555) 987-6543" onChange={(e) => setReplacement(e.target.value)} />
            </label>
          </div>
          <div className="bs-find-opts">
            <label className="bs-check"><input type="checkbox" checked={!!opts.matchCase} onChange={(e) => setOpts({ ...opts, matchCase: e.target.checked })} /> Match capitals</label>
            <label className="bs-check"><input type="checkbox" checked={!!opts.wholeWord} onChange={(e) => setOpts({ ...opts, wholeWord: e.target.checked })} /> Whole words only</label>
            <label className="bs-check"><input type="checkbox" checked={!!opts.links} onChange={(e) => setOpts({ ...opts, links: e.target.checked })} /> Links too (web addresses, emails, phone links)</label>
            <button type="submit" className="bs-btn is-primary" disabled={!matches.length} style={{ marginLeft: "auto" }}>
              Replace all{total ? ` ${total}` : ""}
            </button>
          </div>
          <p className="bs-hint" role="status" style={{ margin: 0 }}>
            {done || (query ? (total ? `Found ${total} time${total === 1 ? "" : "s"} in ${matches.length} place${matches.length === 1 ? "" : "s"}` : "Not found anywhere") : "Type the words to find.")}
          </p>
        </form>
        <ul className="bs-find-list">
          {matches.map((m) => (
            <li key={`${m.where}:${m.id}:${m.key}`}>
              <button type="button" className="bs-find-item" onClick={() => show(m)} title="Show me">
                <em>{where(m)} · {m.label}{m.count > 1 ? ` (${m.count}×)` : ""}</em>
                {highlight(m.text)}
              </button>
              <button type="button" className="bs-btn bs-btn-small" onClick={() => replaceAll([m])} title="Replace just here">Replace</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
