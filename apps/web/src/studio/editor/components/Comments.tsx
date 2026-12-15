import { useCallback, useEffect, useMemo, useState } from "react";
import { pageOrComponent } from "@kiki-studio/schema";
import { useEditor, useHost, type StudioComment } from "../context";
import { nodeLabel } from "./Palette";

const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
const who = (email: string, me: string) => (email === me ? "You" : email.split("@")[0]!);

/** Keeps the team's comments fresh (now, when the drawer opens, and every 20 seconds). */
export function CommentsSync() {
  const { comments: host } = useHost();
  const setComments = useEditor((s) => s.setComments);
  const open = useEditor((s) => s.commentsOpen);
  useEffect(() => {
    if (!host) return;
    let live = true;
    const load = () => host.list().then((list) => live && setComments(list)).catch(() => {});
    load();
    const timer = setInterval(load, 20_000);
    return () => { live = false; clearInterval(timer); };
  }, [host, setComments, open]);
  return null;
}

/** Open threads on each block of a page (for the canvas markers). */
export function openThreadsByNode(comments: StudioComment[], pageId: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of comments) if (!c.parentId && !c.resolvedAt && c.pageId === pageId && c.nodeId) out.set(c.nodeId, (out.get(c.nodeId) ?? 0) + 1);
  return out;
}

/** 💬 Comments: the team's notes on this page's blocks (or all pages), with replies, resolve and delete. */
export function CommentsPanel() {
  const { comments: host, plugins } = useHost();
  const open = useEditor((s) => s.commentsOpen);
  const setOpen = useEditor((s) => s.setCommentsOpen);
  const comments = useEditor((s) => s.comments);
  const setComments = useEditor((s) => s.setComments);
  const target = useEditor((s) => s.commentTarget);
  const commentOn = useEditor((s) => s.commentOn);
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const setPage = useEditor((s) => s.setPage);
  const select = useEditor((s) => s.select);
  const [tab, setTab] = useState<"open" | "resolved">("open");
  const [allPages, setAllPages] = useState(false);
  const [draft, setDraft] = useState("");
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => { if (host) setComments(await host.list()); }, [host, setComments]);
  useEffect(() => { setError(""); }, [open, target]);

  const threads = useMemo(() => {
    const tops = comments.filter((c) => !c.parentId && (allPages || c.pageId === pageId) && (tab === "open" ? !c.resolvedAt : !!c.resolvedAt));
    return tops.reverse().map((t) => ({ top: t, replies: comments.filter((c) => c.parentId === t.id) }));
  }, [comments, allPages, pageId, tab]);

  if (!host || !open) return null;
  const me = host.me;
  const placeName = (c: StudioComment) => {
    const node = c.nodeId ? doc.nodes[c.nodeId] : undefined;
    const page = pageOrComponent(doc, c.pageId);
    const words = node ? String((node.props as { text?: unknown; label?: unknown }).text ?? (node.props as { label?: unknown }).label ?? "").trim() : "";
    const where = node ? `${nodeLabel(node, plugins, doc)}${words ? ` “${words.length > 28 ? `${words.slice(0, 28)}…` : words}”` : ""}` : c.nodeId ? "A deleted block" : "The whole page";
    return allPages || c.pageId !== pageId ? `${page?.name ?? "A deleted page"} · ${where}` : where;
  };
  const go = (c: StudioComment) => {
    if (c.pageId !== pageId && pageOrComponent(doc, c.pageId)) setPage(c.pageId);
    if (c.nodeId && doc.nodes[c.nodeId]) setTimeout(() => select(c.nodeId), 0);
  };
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const targetNode = target?.nodeId ? doc.nodes[target.nodeId] : undefined;

  return (
    <aside className="bs-comments" aria-label="Comments">
      <div className="bs-comments-head">
        <strong>💬 Comments</strong>
        <button type="button" className="bs-link" onClick={() => setOpen(false)} aria-label="Close comments">✕</button>
      </div>
      <div className="bs-segmented" role="tablist" style={{ margin: "0 12px 8px" }}>
        {(["open", "resolved"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "is-active" : ""} onClick={() => setTab(t)}>
            {t === "open" ? "Open" : "Resolved"}
          </button>
        ))}
      </div>
      <label className="bs-check" style={{ margin: "0 12px 8px" }}>
        <input type="checkbox" checked={allPages} onChange={(e) => setAllPages(e.target.checked)} /> All pages
      </label>

      <form className="bs-comments-new" onSubmit={(e) => {
        e.preventDefault();
        const body = draft.trim();
        if (!body) return;
        void act(async () => { await host.add({ pageId: target?.pageId ?? pageId, nodeId: target?.nodeId ?? null, body }); setDraft(""); commentOn(null); setTab("open"); });
      }}>
        <span className="bs-field-label">
          {targetNode ? <>On <strong>{nodeLabel(targetNode, plugins, doc)}</strong> <button type="button" className="bs-link" onClick={() => commentOn({ pageId, nodeId: null })}>(the whole page instead)</button></> : "On this page (select a block and click 💬 to pin it there)"}
        </span>
        <textarea className="bs-input" rows={3} maxLength={2000} value={draft} placeholder="Write a comment for your team…" onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} />
        <button type="submit" className="bs-btn" disabled={busy || !draft.trim()}>Comment</button>
      </form>
      {error && <p className="bs-pagelock-warn" role="alert" style={{ margin: "0 12px 8px" }}>{error}</p>}

      <ul className="bs-comments-list">
        {threads.length === 0 && <li className="bs-hint" style={{ padding: "8px 12px" }}>{tab === "open" ? "No open comments here." : "Nothing resolved yet."}</li>}
        {threads.map(({ top, replies: rs }) => (
          <li key={top.id} className="bs-thread">
            <button type="button" className="bs-thread-place" onClick={() => go(top)} title="Show this block">📍 {placeName(top)}</button>
            {[top, ...rs].map((c) => (
              <div key={c.id} className="bs-comment">
                <div className="bs-comment-meta"><strong>{who(c.author, me)}</strong> <span>{ago(c.createdAt)}</span>
                  <button type="button" className="bs-link" aria-label="Delete comment" title={c.parentId ? "Delete this reply" : "Delete this comment and its replies"}
                    onClick={() => void act(() => host.remove(c.id))}>🗑</button>
                </div>
                <p>{c.body}</p>
              </div>
            ))}
            {top.resolvedAt && <p className="bs-hint" style={{ margin: "4px 0" }}>✓ Resolved by {who(top.resolvedBy ?? "", me)} {ago(top.resolvedAt)}</p>}
            <form className="bs-thread-actions" onSubmit={(e) => {
              e.preventDefault();
              const body = (replies[top.id] ?? "").trim();
              if (!body) return;
              void act(async () => { await host.add({ pageId: top.pageId, nodeId: top.nodeId, body, parentId: top.id }); setReplies((r) => ({ ...r, [top.id]: "" })); });
            }}>
              <input className="bs-input" maxLength={2000} placeholder="Reply…" aria-label="Reply" value={replies[top.id] ?? ""} onChange={(e) => setReplies((r) => ({ ...r, [top.id]: e.target.value }))} />
              <button type="button" className="bs-btn bs-btn-small" disabled={busy} onClick={() => void act(() => host.resolve(top.id, !top.resolvedAt))}>
                {top.resolvedAt ? "Reopen" : "✓ Resolve"}
              </button>
            </form>
          </li>
        ))}
      </ul>
    </aside>
  );
}
