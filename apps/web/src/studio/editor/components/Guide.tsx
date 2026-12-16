import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { pageOrComponent } from "@kiki-studio/schema";
import { useEditor, useEditorStore, useHost } from "../context";
import type { EditorState } from "../store";
import { nodeLabel } from "./Palette";

type Turn = { role: "user" | "assistant"; content: string };

/** What a "Show me" button does: only these (the Guide is told the same list). */
const ACTIONS: Record<string, (s: EditorState) => void> = {
  templates: (s) => s.setTemplatesOpen(true),
  sections: (s) => s.setSectionsOpen(true),
  pages: (s) => s.setPagesOpen(true),
  map: (s) => s.setMapOpen(true),
  style: (s) => s.setStyleOpen(true),
  check: (s) => s.setCheckOpen(true),
  preview: (s) => s.setPreview(true),
  edit: (s) => s.setPreview(false),
  mobile: (s) => s.setDevice("mobile"),
  desktop: (s) => s.setDevice("desktop"),
  history: (s) => s.setHistoryOpen(true),
  languages: (s) => s.setLanguagesOpen(true),
  content: (s) => s.openContent(),
  media: (s) => s.openMedia(),
  find: (s) => s.setFindOpen(true),
  comments: (s) => s.setCommentsOpen(true),
  project: (s) => { s.setPreview(false); s.select(null); },
  command: (s) => s.setCommandOpen(true),
};

const STARTERS = [
  "I'm new here. How do I build my site, step by step?",
  "How do I change my colors and fonts?",
  "How do I add a new page?",
  "How do I make my site look good on phones?",
  "How do I add a contact form?",
  "How do I publish and use my own domain?",
];

/** **bold** inside a line, as text (never HTML). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>);
}

/** An answer: paragraphs, numbered and bulleted steps, bold, and [[action:id|words]] buttons. */
function Answer({ text, run }: { text: string; run: (id: string) => void }) {
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: ReactNode[] } | null = null;
  const flush = () => {
    if (!list) return;
    out.push(list.ordered ? <ol key={out.length}>{list.items}</ol> : <ul key={out.length}>{list.items}</ul>);
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const action = line.match(/^\[\[action:([a-z]+)\|([^\]]{1,60})\]\]$/);
    if (action) {
      flush();
      const [, id, words] = action;
      if (ACTIONS[id!]) out.push(<button key={out.length} type="button" className="bs-btn bs-btn-small bs-guide-action" onClick={() => run(id!)}>➜ {words}</button>);
      continue;
    }
    const num = line.match(/^(\d+)[.)]\s+(.*)$/);
    const bullet = line.match(/^[-•*]\s+(.*)$/);
    if (num || bullet) {
      const ordered = !!num;
      if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; }
      (list as { items: ReactNode[] }).items.push(<li key={(list as { items: ReactNode[] }).items.length}>{inline((num ? num[2] : bullet![1])!.replace(/\[\[action:[^\]]*\]\]/g, ""))}</li>);
      continue;
    }
    flush();
    if (!line) continue;
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    out.push(heading ? <p key={out.length}><strong>{heading[1]}</strong></p> : <p key={out.length}>{inline(line.replace(/\[\[action:[^\]]*\]\]/g, ""))}</p>);
  }
  flush();
  return <>{out}</>;
}

/** 🧭 The Studio Guide: ask how to do anything, get step-by-step help with buttons that open the right panel. */
export function GuidePanel() {
  const { guide, plugins } = useHost();
  const open = useEditor((s) => s.guideOpen);
  const setOpen = useEditor((s) => s.setGuideOpen);
  const store = useEditorStore();
  const docId = useEditor((s) => s.doc.id);
  const [turns, setTurns] = useState<Turn[]>(() => {
    try { return JSON.parse(sessionStorage.getItem(`kiki-guide:${docId}`) ?? "[]"); } catch { return []; }
  });
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ available: boolean; reason: string | null; left: number } | null>(null);
  const [error, setError] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open || !guide) return;
    guide.status().then(setStatus).catch(() => setStatus(null));
  }, [open, guide]);
  useEffect(() => {
    try { sessionStorage.setItem(`kiki-guide:${docId}`, JSON.stringify(turns.slice(-30))); } catch { /* full */ }
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [turns, docId]);

  if (!guide || !open) return null;

  // Where they are, so answers start from there
  const where = (): Record<string, string> => {
    const s = store.getState();
    const node = s.selectedId ? s.doc.nodes[s.selectedId] : undefined;
    return {
      page: pageOrComponent(s.doc, s.pageId)?.name ?? "",
      selected: node ? nodeLabel(node, plugins, s.doc) : "nothing (the Project settings show on the right)",
      view: s.preview ? "Preview" : s.device,
      pages: String(s.doc.pages.length),
      language: s.lang ?? "",
    };
  };
  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    setError("");
    const history: Turn[] = [...turns, { role: "user", content: q.slice(0, 2000) }];
    setTurns([...history, { role: "assistant", content: "" }]);
    setDraft("");
    setBusy(true);
    const ctrl = new AbortController();
    stop.current = ctrl;
    let answer = "";
    try {
      await guide.ask(history.slice(-20), where(), (text) => {
        answer += text;
        setTurns([...history, { role: "assistant", content: answer }]);
      }, ctrl.signal);
      if (!answer.trim()) {
        setTurns(history.slice(0, -1));
        setDraft(q);
        setError("No answer came back. Try again.");
      }
    } catch (e) {
      if (ctrl.signal.aborted) {
        if (!answer.trim()) setTurns(history);
      } else {
        setTurns(answer.trim() ? [...history, { role: "assistant", content: answer }] : history.slice(0, -1));
        setDraft(answer.trim() ? "" : q);
        setError(e instanceof Error ? e.message : "The Guide couldn't answer. Try again.");
      }
    } finally {
      setBusy(false);
      stop.current = null;
      guide.status().then(setStatus).catch(() => {});
    }
  };
  const run = (id: string) => ACTIONS[id]?.(store.getState());
  const off = status && !status.available;

  return (
    <aside className="bs-comments bs-guide" aria-label="Studio Guide">
      <div className="bs-comments-head">
        <strong>🧭 Studio Guide</strong>
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {turns.length > 0 && !busy && <button type="button" className="bs-link" onClick={() => setTurns([])}>New chat</button>}
          <button type="button" className="bs-link" onClick={() => setOpen(false)} aria-label="Close the Guide">✕</button>
        </span>
      </div>
      <div className="bs-guide-list" ref={list} aria-live="polite">
        {turns.length === 0 && (
          <div className="bs-guide-hello">
            <p>Hi! Ask me how to do anything in KIKI Studio and I'll walk you through it, step by step.</p>
            <div className="bs-chips">
              {STARTERS.map((s) => <button key={s} type="button" className="bs-chip" disabled={busy || !!off} onClick={() => void ask(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={`bs-guide-turn is-${t.role}`}>
            {t.role === "user" ? <p>{t.content}</p> : t.content ? <Answer text={t.content} run={run} /> : <p className="bs-hint">Thinking…</p>}
          </div>
        ))}
      </div>
      {off && (
        <p className="bs-pagelock-warn" style={{ margin: "0 12px 8px" }}>
          {status!.reason === "plan" ? "The Studio Guide comes with the Growth, Pro and Premium plans." : status!.reason === "off" ? "The Studio Guide isn't switched on yet." : "The Guide can't answer right now."}
        </p>
      )}
      {error && <p className="bs-pagelock-warn" role="alert" style={{ margin: "0 12px 8px" }}>{error}</p>}
      <form className="bs-comments-new" onSubmit={(e) => { e.preventDefault(); void ask(draft); }}>
        <textarea className="bs-input" rows={2} maxLength={2000} value={draft} disabled={!!off} placeholder="Ask anything, e.g. How do I add my menu?"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <div className="bs-row" style={{ alignItems: "center" }}>
          {status && status.available && <span className="bs-hint" style={{ margin: 0 }}>{status.left} questions left today</span>}
          {busy
            ? <button type="button" className="bs-btn" onClick={() => stop.current?.abort()}>Stop</button>
            : <button type="submit" className="bs-btn is-primary" disabled={!draft.trim() || !!off}>Ask</button>}
        </div>
      </form>
    </aside>
  );
}
