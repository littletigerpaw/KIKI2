import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useEditor, useEditorStore, useHost } from "../context";
import type { EditorState } from "../store";
import { CONTROLS, type GuideControl } from "../guide/controls";
import { TOPICS, answerFor, matchTopics, normalize } from "../guide/match";
import type { GuideTopic } from "../guide/topics";

/** What a "Show me" button does: only these. */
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
  "How do I publish and use my own domain?",
];

/** The manual's chapters (topics not listed here go under "More"). */
const CHAPTERS: [string, string[]][] = [
  ["Getting started", ["first-site", "template", "rebuild", "preview", "undo", "shortcuts", "human-help"]],
  ["Words, photos and blocks", ["edit-text", "photos", "alt-text", "add-block", "move-blocks", "sections", "section-style", "buttons", "copy-style", "lightbox", "components", "find-replace", "comments"]],
  ["Colors and fonts", ["colors", "fonts", "swatches", "text-styles", "block-settings"]],
  ["Pages and menus", ["add-page", "site-map", "page-address", "menu", "every-page", "password"]],
  ["Phones", ["phones"]],
  ["Lists, forms and interactive parts", ["lists", "item-pages", "forms", "form-steps", "widgets", "tabs", "popups", "announcement", "schedule", "live-blocks", "ab-test"]],
  ["Publishing and growing", ["check", "publish", "domain", "google", "languages", "privacy", "music"]],
];

type Turn =
  | { role: "user"; text: string }
  | { role: "bot"; topic?: string; control?: string; maybe: string[]; question: string }
  | { role: "ai"; text: string };

const topicOf = (id: string) => TOPICS.find((t) => t.id === id);
const controlOf = (label: string) => CONTROLS.find((c) => c.label === label);

/** **bold** inside a line, as text (never HTML). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>);
}

const BLOCK_NAMES: Record<string, string> = {
  container: "sections", heading: "headings", text: "text", button: "buttons", image: "photos", menu: "menus", form: "forms", collection: "collection lists",
  social: "social links", search: "search boxes", progress: "progress bars", stat: "numbers", list: "lists", ticker: "scrolling text", gallery: "galleries", quote: "testimonials", logos: "logo strips", steps: "steps blocks", table: "tables", compare: "before / after blocks", plugin: "Live from KIKI blocks", faq: "FAQs", slideshow: "slideshows",
};

function ControlCard({ c }: { c: GuideControl }) {
  const blocks = c.blocks.map((b) => BLOCK_NAMES[b] ?? b).filter(Boolean);
  return (
    <div className="bs-guide-control">
      <p>📍 <strong>{c.label}</strong></p>
      <p>
        {c.kind === "command" ? <>Press <strong>⌘K</strong> (Ctrl+K), type <strong>{c.label}</strong> and press Enter.</>
          : <>It's in {c.area}{c.section ? <> → <strong>{c.section}</strong></> : null}.</>}
        {blocks.length ? <> For {blocks.join(", ")}.</> : null}
      </p>
    </div>
  );
}

function TopicAnswer({ t, run, open }: { t: GuideTopic; run: (id: string) => void; open: (id: string) => void }) {
  return (
    <>
      <p><strong>{t.title}</strong></p>
      <ol>{t.steps.map((s, i) => <li key={i}>{inline(s)}</li>)}</ol>
      {t.tip && <p className="bs-guide-tip">💡 {inline(t.tip)}</p>}
      {t.actions?.map(([id, label]) => ACTIONS[id] && (
        <button key={id} type="button" className="bs-btn bs-btn-small bs-guide-action" onClick={() => run(id)}>➜ {label}</button>
      ))}
      {!!t.next?.length && (
        <div className="bs-guide-next">
          <span>Next:</span>
          {t.next.map((id) => topicOf(id) && <button key={id} type="button" className="bs-chip" onClick={() => open(id)}>{topicOf(id)!.title}</button>)}
        </div>
      )}
    </>
  );
}

/** Plain text answers from the AI (optional): steps, bold and [[action:id|words]] buttons. */
function AiAnswer({ text, run }: { text: string; run: (id: string) => void }) {
  const out: ReactNode[] = [];
  let items: ReactNode[] = [];
  const flush = () => { if (items.length) out.push(<ol key={out.length}>{items}</ol>); items = []; };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const action = line.match(/^\[\[action:([a-z]+)\|([^\]]{1,60})\]\]$/);
    if (action) { flush(); if (ACTIONS[action[1]!]) out.push(<button key={out.length} type="button" className="bs-btn bs-btn-small bs-guide-action" onClick={() => run(action[1]!)}>➜ {action[2]}</button>); continue; }
    const step = line.match(/^(?:\d+[.)]|[-•*])\s+(.*)$/);
    if (step) { items.push(<li key={items.length}>{inline(step[1]!)}</li>); continue; }
    flush();
    if (line) out.push(<p key={out.length}>{inline(line.replace(/^#+\s*/, ""))}</p>);
  }
  flush();
  return <>{out}</>;
}

/** The "Need help?" bubble in the corner of the page being edited (where people look for a help bot). */
export function GuideBubble() {
  const open = useEditor((s) => s.guideOpen);
  const preview = useEditor((s) => s.preview);
  const setOpen = useEditor((s) => s.setGuideOpen);
  if (open || preview) return null;
  return (
    <button type="button" className="bs-guide-bubble" onClick={() => setOpen(true)} title="Studio Guide: ask how to do anything, step by step (free)">
      <span aria-hidden>🧭</span> Need help? Ask the Guide
    </button>
  );
}

/** 🧭 The Studio Guide: the manual of everything in Studio, answering questions for free in the browser. */
export function GuidePanel() {
  const { guide: ai } = useHost();
  const open = useEditor((s) => s.guideOpen);
  const setOpen = useEditor((s) => s.setGuideOpen);
  const store = useEditorStore();
  const docId = useEditor((s) => s.doc.id);
  const [view, setView] = useState<"chat" | "manual">("chat");
  const [turns, setTurns] = useState<Turn[]>(() => {
    try { return JSON.parse(sessionStorage.getItem(`kiki-guide:${docId}`) ?? "[]"); } catch { return []; }
  });
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState("");
  const [aiOn, setAiOn] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  // A question handed over from elsewhere (BLOCKS search): answer it as the Guide opens
  const handed = useEditor((s) => s.guideAsk);
  useEffect(() => {
    if (!open || !handed) return;
    const s = store.getState();
    const q = handed.trim().slice(0, 500);
    s.askGuide(null);
    if (!q) return;
    const a = answerFor(q, s.selectedId ? s.doc.nodes[s.selectedId]?.type : undefined);
    setTurns((t) => [...t, { role: "user", text: q }, { role: "bot", topic: a.sure?.id, control: a.control?.label, maybe: a.maybe.map((m) => m.id), question: q }]);
    setView("chat");
  }, [open, handed, store]);
  useEffect(() => {
    if (!open || !ai) return;
    ai.status().then((s) => setAiOn(s.available)).catch(() => setAiOn(false));
  }, [open, ai]);
  useEffect(() => {
    try { sessionStorage.setItem(`kiki-guide:${docId}`, JSON.stringify(turns.slice(-40))); } catch { /* full */ }
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [turns, docId]);

  const found = useMemo(() => (filter.trim() ? matchTopics(filter).slice(0, 12).map((m) => m.topic) : []), [filter]);
  const foundControls = useMemo(() => {
    const q = normalize(filter);
    return q.length > 1 ? CONTROLS.filter((c) => normalize(c.label).includes(q)).slice(0, 20) : [];
  }, [filter]);

  if (!open) return null;
  const selectedType = () => { const s = store.getState(); return s.selectedId ? s.doc.nodes[s.selectedId]?.type : undefined; };
  const run = (id: string) => ACTIONS[id]?.(store.getState());
  const ask = (question: string) => {
    const q = question.trim().slice(0, 500);
    if (!q) return;
    const a = answerFor(q, selectedType());
    setTurns((t) => [...t, { role: "user", text: q }, { role: "bot", topic: a.sure?.id, control: a.control?.label, maybe: a.maybe.map((m) => m.id), question: q }]);
    setDraft("");
    setView("chat");
  };
  const openTopic = (id: string) => {
    const t = topicOf(id);
    if (!t) return;
    setTurns((all) => [...all, { role: "user", text: t.title }, { role: "bot", topic: id, maybe: [], question: t.title }]);
    setView("chat");
  };
  const askAi = async (question: string) => {
    if (!ai || aiBusy) return;
    setAiBusy(true);
    type Msg = { role: "user" | "assistant"; content: string };
    const history: Msg[] = [];
    for (const t of turns) {
      if (t.role === "user") history.push({ role: "user", content: t.text });
      else if (t.role === "ai" && t.text) history.push({ role: "assistant", content: t.text });
    }
    const s = store.getState();
    let text = "";
    setTurns((t) => [...t, { role: "ai", text: "" }]);
    try {
      await ai.ask([...history.slice(-10), { role: "user", content: question }], { page: s.doc.pages.find((p) => p.id === s.pageId)?.name ?? "", selected: selectedType() ?? "nothing", view: s.preview ? "Preview" : s.device }, (piece) => {
        text += piece;
        setTurns((t) => [...t.slice(0, -1), { role: "ai", text }]);
      });
    } catch (e) {
      setTurns((t) => [...t.slice(0, -1), { role: "ai", text: text || `⚠️ ${e instanceof Error ? e.message : "The AI couldn't answer."}` }]);
    } finally {
      setAiBusy(false);
    }
  };

  const chapterOf = new Set(CHAPTERS.flatMap(([, ids]) => ids));
  const blockPages = TOPICS.filter((t) => t.id.startsWith("block-") && t.id !== "block-settings");
  const more = TOPICS.filter((t) => !chapterOf.has(t.id) && !t.id.startsWith("block-"));

  return (
    <aside className="bs-comments bs-guide" aria-label="Studio Guide">
      <div className="bs-comments-head">
        <strong>🧭 Studio Guide</strong>
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {view === "chat" && turns.length > 0 && <button type="button" className="bs-link" onClick={() => setTurns([])}>New chat</button>}
          <button type="button" className="bs-link" onClick={() => setOpen(false)} aria-label="Close the Guide">✕</button>
        </span>
      </div>
      <div className="bs-segmented" role="tablist" style={{ margin: "0 12px 8px" }}>
        <button type="button" role="tab" aria-selected={view === "chat"} className={view === "chat" ? "is-active" : ""} onClick={() => setView("chat")}>💬 Ask</button>
        <button type="button" role="tab" aria-selected={view === "manual"} className={view === "manual" ? "is-active" : ""} onClick={() => setView("manual")}>📖 Manual</button>
      </div>

      {view === "manual" ? (
        <div className="bs-guide-list">
          <input className="bs-input" value={filter} placeholder="Search the manual and every setting…" aria-label="Search the manual" onChange={(e) => setFilter(e.target.value)} />
          {filter.trim() ? (
            <>
              {found.map((t) => <button key={t.id} type="button" className="bs-guide-topic" onClick={() => openTopic(t.id)}>{t.title}</button>)}
              {foundControls.length > 0 && <p className="bs-guide-chapter">Settings and buttons</p>}
              {foundControls.map((c) => <ControlCard key={c.label} c={c} />)}
              {!found.length && !foundControls.length && <p className="bs-hint">Nothing by that name. Try other words, or ask in 💬 Ask.</p>}
            </>
          ) : (
            <>
              {CHAPTERS.map(([name, ids]) => (
                <div key={name}>
                  <p className="bs-guide-chapter">{name}</p>
                  {ids.map((id) => topicOf(id) && <button key={id} type="button" className="bs-guide-topic" onClick={() => openTopic(id)}>{topicOf(id)!.title}</button>)}
                </div>
              ))}
              <p className="bs-guide-chapter">Every block</p>
              {blockPages.map((t) => <button key={t.id} type="button" className="bs-guide-topic" onClick={() => openTopic(t.id)}>{t.title}</button>)}
              {more.length > 0 && <p className="bs-guide-chapter">More</p>}
              {more.map((t) => <button key={t.id} type="button" className="bs-guide-topic" onClick={() => openTopic(t.id)}>{t.title}</button>)}
              <details className="bs-guide-all">
                <summary>Every setting and button in Studio, A–Z ({CONTROLS.length})</summary>
                {CONTROLS.map((c) => <ControlCard key={c.label} c={c} />)}
              </details>
            </>
          )}
        </div>
      ) : (
        <div className="bs-guide-list" ref={list} aria-live="polite">
          {turns.length === 0 && (
            <div className="bs-guide-hello">
              <p>Hi! Ask me how to do anything in KIKI Studio and I'll walk you through it, step by step. Or browse the 📖 Manual.</p>
              <div className="bs-chips">{STARTERS.map((s) => <button key={s} type="button" className="bs-chip" onClick={() => ask(s)}>{s}</button>)}</div>
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={`bs-guide-turn is-${t.role === "user" ? "user" : "assistant"}`}>
              {t.role === "user" ? <p>{t.text}</p>
                : t.role === "ai" ? (t.text ? <AiAnswer text={t.text} run={run} /> : <p className="bs-hint">Thinking…</p>)
                : (
                  <>
                    {t.control && controlOf(t.control) && <ControlCard c={controlOf(t.control)!} />}
                    {t.topic && topicOf(t.topic) && <TopicAnswer t={topicOf(t.topic)!} run={run} open={openTopic} />}
                    {!t.topic && (
                      <>
                        {!t.control && <p>{t.maybe.length ? "I'm not sure I understood. Did you mean:" : "I don't have an answer for that yet. Try other words, or browse the 📖 Manual."}</p>}
                        {t.control && t.maybe.length > 0 && <p>Or did you mean:</p>}
                        <div className="bs-chips" style={{ margin: 0 }}>
                          {t.maybe.map((id) => topicOf(id) && <button key={id} type="button" className="bs-chip" onClick={() => openTopic(id)}>{topicOf(id)!.title}</button>)}
                        </div>
                        {!t.maybe.length && !t.control && <p className="bs-hint">A person can help too: ← Dashboard → Help & support.</p>}
                      </>
                    )}
                    {t.topic && t.maybe.length > 0 && (
                      <div className="bs-guide-next"><span>Also:</span>{t.maybe.map((id) => topicOf(id) && <button key={id} type="button" className="bs-chip" onClick={() => openTopic(id)}>{topicOf(id)!.title}</button>)}</div>
                    )}
                    {aiOn && !t.topic && i === turns.length - 1 && (
                      <button type="button" className="bs-btn bs-btn-small bs-guide-action" disabled={aiBusy} onClick={() => void askAi(t.question)}>✨ Ask AI instead</button>
                    )}
                  </>
                )}
            </div>
          ))}
        </div>
      )}

      <form className="bs-comments-new" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
        <textarea className="bs-input" rows={2} maxLength={500} value={draft} placeholder="Ask anything, e.g. How do I add my menu?"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <button type="submit" className="bs-btn is-primary" disabled={!draft.trim()} style={{ alignSelf: "flex-end" }}>Ask</button>
      </form>
    </aside>
  );
}
