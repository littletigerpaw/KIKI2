import { useMemo } from "react";
import { checkDocument, type Issue } from "@kiki-studio/schema";
import { useEditor, useHost } from "../context";

const ICON: Record<Issue["severity"], string> = { error: "🔴", warning: "🟡", tip: "🔵" };
const LABEL: Record<Issue["severity"], string> = { error: "Must fix", warning: "Should fix", tip: "Tip" };

/** The site checker: what to fix before publishing, page by page, with "Show me". */
export function CheckPanel() {
  const open = useEditor((s) => s.checkOpen);
  const setOpen = useEditor((s) => s.setCheckOpen);
  const doc = useEditor((s) => s.doc);
  const setPage = useEditor((s) => s.setPage);
  const editComponent = useEditor((s) => s.editComponent);
  const finishComponent = useEditor((s) => s.finishComponent);
  const returnPageId = useEditor((s) => s.returnPageId);
  const select = useEditor((s) => s.select);
  const { knownPaths } = useHost();
  const issues = useMemo(() => (open ? checkDocument(doc, { knownPaths }) : []), [open, doc, knownPaths]);
  if (!open) return null;
  const counts = { error: 0, warning: 0, tip: 0 };
  issues.forEach((i) => counts[i.severity]++);
  const show = (i: Issue) => {
    if (doc.components?.some((c) => c.id === i.pageId)) editComponent(i.pageId);
    else {
      if (returnPageId) finishComponent();
      setPage(i.pageId);
    }
    if (i.nodeId) setTimeout(() => select(i.nodeId!), 0);
  };
  return (
    <aside className="bs-checkpanel" aria-label="Site check">
      <header className="bs-check-head">
        <strong>Site check</strong>
        <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
      </header>
      <p className="bs-check-sum">
        {issues.length === 0 ? "✓ Looking great: nothing to fix." : `${ICON.error} ${counts.error} must fix · ${ICON.warning} ${counts.warning} should fix · ${ICON.tip} ${counts.tip} tips`}
      </p>
      {[...doc.pages, ...(doc.components ?? []).map((c) => ({ id: c.id, name: `🧩 ${c.name} (every copy)` }))].map((page) => {
        const list = issues.filter((i) => i.pageId === page.id);
        if (!list.length) return null;
        return (
          <section key={page.id}>
            <h3 className="bs-check-page">{page.name}</h3>
            <ul className="bs-check-list">
              {list.map((i, k) => (
                <li key={k} className={`bs-check-item is-${i.severity}`}>
                  <span title={LABEL[i.severity]} aria-label={LABEL[i.severity]}>{ICON[i.severity]}</span>
                  <span className="bs-check-msg">{i.message}</span>
                  {i.nodeId && <button type="button" className="bs-chip" onClick={() => show(i)}>Show me</button>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </aside>
  );
}
