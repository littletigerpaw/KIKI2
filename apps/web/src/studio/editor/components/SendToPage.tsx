/**
 * 📄 in a block's settings: copy or move the block (a whole section, or one button) to another page in one click.
 * It lands above that page's footer; then "Go there" opens that page with it selected.
 */
import { useEffect, useRef, useState } from "react";
import { sendToPage } from "@kiki-studio/schema";
import { useEditor } from "../context";

export function SendToPage({ nodeId }: { nodeId: string }) {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const commit = useEditor((s) => s.commit);
  const setPage = useEditor((s) => s.setPage);
  const select = useEditor((s) => s.select);
  const [open, setOpen] = useState<{ top: number; right: number } | null>(null);
  const [done, setDone] = useState<{ page: string; pageId: string; id: string; moved: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pages = doc.pages.filter((p) => p.id !== pageId && !p.collection);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) { setOpen(null); setDone(null); } };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(null); setDone(null); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const send = (to: string, mode: "copy" | "move") => {
    let newId: string | null = null;
    commit((d) => { const r = sendToPage(d, nodeId, to, mode); newId = r.newId; return r.doc; });
    const page = doc.pages.find((p) => p.id === to);
    if (newId && page) setDone({ page: page.name, pageId: to, id: newId, moved: mode === "move" });
  };
  const go = () => {
    if (!done) return;
    setPage(done.pageId);
    select(done.id);
    setOpen(null);
    setDone(null);
  };

  if (!pages.length) return null;
  return (
    <div className="bs-sendto" ref={box}>
      <button type="button" title="Copy or move to another page" aria-expanded={!!open} aria-haspopup="dialog"
        onClick={(e) => {
          // Pinned to the screen under the button, so the settings panel's edge doesn't cut it off
          const r = e.currentTarget.getBoundingClientRect();
          setOpen(open ? null : { top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
          setDone(null);
        }}>📄</button>
      {open && (
        <div className="bs-sendto-pop" role="dialog" aria-label="Copy or move to another page" style={{ top: open.top, right: open.right }}>
          {done ? (
            <>
              <p className="bs-sendto-done" role="status">✓ {done.moved ? "Moved" : "Copied"} to <strong>{done.page}</strong>, above its footer.</p>
              <div className="bs-row">
                <button type="button" className="bs-btn is-primary" onClick={go}>Go to {done.page}</button>
                {!done.moved && <button type="button" className="bs-btn" onClick={() => setDone(null)}>Another page</button>}
              </div>
            </>
          ) : (
            <>
              <p className="bs-sendto-title">Send this to another page</p>
              <ul>
                {pages.map((p) => (
                  <li key={p.id}>
                    <span title={p.path}>📄 {p.name}</span>
                    <button type="button" className="bs-btn bs-btn-small" onClick={() => send(p.id, "copy")} aria-label={`Copy to ${p.name}`}>Copy</button>
                    <button type="button" className="bs-btn bs-btn-small" onClick={() => send(p.id, "move")} aria-label={`Move to ${p.name}`}>Move</button>
                  </li>
                ))}
              </ul>
              <p className="bs-hint">It goes at the end of that page, above the footer. ⌘Z undoes it.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
