import { useEffect, useState } from "react";
import { isRootNode, lookName, similarBlocks } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { rootOf } from "../store";

/** After Copy style: paste the look here, on every similar block of this page, or across the whole site. */
export function StyleClipBar() {
  const clip = useEditor((s) => s.styleClip);
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const selectedId = useEditor((s) => s.selectedId);
  const pasteStyle = useEditor((s) => s.pasteStyle);
  const clear = useEditor((s) => s.clearStyleClip);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => setDone(null), [selectedId, clip]);
  if (!clip) return null;

  const name = lookName(clip);
  const onPage = similarBlocks(doc, clip, { pageRootId: rootOf(doc, pageId) }).length;
  const onSite = similarBlocks(doc, clip, "site").length;
  const canHere = !!selectedId && !!doc.nodes[selectedId] && !isRootNode(doc, selectedId);
  const noun = name === "Text" ? "text block" : name === "Social icons" ? "social icon set" : name.toLowerCase();
  const plural = (n: number) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  const go = (scope: "one" | "page" | "site") => {
    const n = pasteStyle(scope);
    setDone(n ? `Done: ${n === 1 ? "1 block" : `${n} blocks`} changed (⌘Z to undo)` : "Nothing to change");
  };

  return (
    <div className="bs-styleclip" role="region" aria-label="Copied style">
      <div className="bs-styleclip-head">
        <span>🖌 {name} look copied</span>
        <button type="button" className="bs-link" title="Forget the copied style" aria-label="Forget the copied style" onClick={clear}>✕</button>
      </div>
      <div className="bs-styleclip-actions">
        <button type="button" className="bs-btn bs-btn-small" disabled={!canHere} title="⌥⌘V" onClick={() => go("one")}>Paste here</button>
        {onPage > 1 && <button type="button" className="bs-btn bs-btn-small" onClick={() => go("page")}>All {plural(onPage)} on this page</button>}
        {onSite > onPage && <button type="button" className="bs-btn bs-btn-small" onClick={() => go("site")}>All {plural(onSite)} on the site</button>}
      </div>
      {done && <p className="bs-hint" style={{ margin: "6px 0 0" }}>{done}</p>}
    </div>
  );
}
