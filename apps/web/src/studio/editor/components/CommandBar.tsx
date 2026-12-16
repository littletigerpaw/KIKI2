import { useEffect, useMemo, useRef, useState } from "react";
import { COLOR_KITS, FONT_PAIRS, MOTION_STYLES, languageName, languageNative, mainLanguage, syncMenus, type DesignDocument } from "@kiki-studio/schema";
import { paletteFor, sectionPresets, specToNodes } from "@kiki-studio/templates";
import { useEditorStore, useEditor, useHost } from "../context";
import type { EditorState } from "../store";
import { BLOCKS } from "./Palette";

interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: string;
  keywords?: string;
  run: (s: EditorState) => void;
}

const isMac = typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? "⌘" : "Ctrl+";

/** Every heading, text and button on the site, to find by its words. */
function findable(doc: DesignDocument): Command[] {
  const out: Command[] = [];
  for (const page of doc.pages) {
    const walk = (id: string) => {
      const n = doc.nodes[id];
      if (!n) return;
      const words = n.type === "heading" || n.type === "text" ? n.props.text : n.type === "button" ? n.props.label : "";
      if (words.trim()) {
        out.push({
          id: `find:${id}`, group: "On your site", icon: n.type === "button" ? "⏵" : n.type === "heading" ? "H" : "¶",
          label: words.length > 70 ? `${words.slice(0, 70)}…` : words, hint: page.name, keywords: words,
          run: (s) => { s.setPage(page.id); s.setPreview(false); s.select(id); },
        });
      }
      n.children.forEach(walk);
    };
    walk(page.rootId);
  }
  return out;
}

/** Fuzzy enough: every word typed must appear; labels that start with it rank first. */
function score(c: Command, words: string[]): number {
  const label = c.label.toLowerCase();
  const hay = `${label} ${c.group.toLowerCase()} ${(c.keywords ?? "").toLowerCase()} ${(c.hint ?? "").toLowerCase()}`;
  if (!words.every((w) => hay.includes(w))) return -1;
  let s = 0;
  if (label.startsWith(words[0]!)) s += 10;
  if (words.every((w) => label.includes(w))) s += 5;
  if (c.group === "On your site") s -= 3;
  return s;
}

/** ⌘K: find and do anything (actions, pages, blocks, sections, styles, words on the site) by typing. */
export function CommandBar({ templatesAvailable }: { templatesAvailable: boolean }) {
  const open = useEditor((s) => s.commandOpen);
  const setOpen = useEditor((s) => s.setCommandOpen);
  const doc = useEditor((s) => s.doc);
  const selectedId = useEditor((s) => s.selectedId);
  const hasStyleClip = useEditor((s) => !!s.styleClip);
  const hasCommentHost = !!useHost().comments;
  const hasGuide = !!useHost().guide;
  const store = useEditorStore();
  const { ai, media } = useHost();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    if (!open) return [];
    const list: Command[] = [
      { id: "page", group: "Do", icon: "＋", label: "Add a page", keywords: "new page about services contact", run: (s) => s.setPagesOpen(true) },
      ...(ai?.rebuild ? [{ id: "rebuild", group: "Do", icon: "🔁", label: "Rebuild my old website from screenshots", keywords: "import migrate move existing site wix squarespace copy", run: (s: EditorState) => s.setRebuildOpen(true) }] : []),
      ...(media ? [{ id: "media", group: "Do", icon: "🖼", label: "Media library: your photos and music", keywords: "images uploads pictures files storage unused", run: (s: EditorState) => s.openMedia() }] : []),
      { id: "content", group: "Do", icon: "🗂", label: "Content: team, services, testimonials and other lists", keywords: "collections cms items database list repeat cards", run: (s: EditorState) => s.openContent() },
      { id: "tests", group: "Do", icon: "🧪", label: "A/B tests and results", keywords: "experiment split test conversion compare headline", run: (s) => s.setTestsOpen(true) },
      ...(selectedId && !doc.experiments?.some((e) => e.nodeId === selectedId || e.variantId === selectedId) ? [{ id: "abstart", group: "Selected block", icon: "🧪", label: "Test a B version of it (A/B test)", keywords: "experiment split", run: (s: EditorState) => s.showDialog({ message: "Name this test", input: "My A/B test", okLabel: "Start test", onOk: (name) => s.startTest(name) }) }] : []),
      ...(hasCommentHost ? [{ id: "comments", group: "Do", icon: "💬", label: "Comments from your team", keywords: "feedback notes review discuss resolve", run: (s: EditorState) => s.setCommentsOpen(true) }] : []),
      ...(hasCommentHost && selectedId ? [{ id: "comment-on", group: "Selected block", icon: "💬", label: "Comment on it", keywords: "feedback note review", run: (s: EditorState) => s.commentOn({ pageId: s.pageId, nodeId: selectedId }) }] : []),
      ...(hasGuide ? [{ id: "guide", group: "Do", icon: "🧭", label: "Ask the Studio Guide (step-by-step help)", keywords: "help how do i tutorial question assistant ai learn", run: (s: EditorState) => s.setGuideOpen(true) }] : []),
      { id: "find", group: "Do", icon: "🔎", label: "Find and replace words everywhere", hint: `⇧${MOD}F`, keywords: "search change phone number price rename update text all pages", run: (s: EditorState) => s.setFindOpen(true) },
      { id: "history", group: "Do", icon: "🕘", label: "History: compare and bring back versions", keywords: "versions restore compare backup earlier undo published checkpoint", run: (s) => s.setHistoryOpen(true) },
      { id: "languages", group: "Do", icon: "🌐", label: "Languages: translate the site", keywords: "multilingual translation international french spanish locale", run: (s) => s.setLanguagesOpen(true) },
      ...(doc.languages?.others ?? []).map((c) => ({ id: `lang:${c}`, group: "Languages", icon: "🌐", label: `Edit in ${languageNative(c)}`, keywords: `translate ${languageName(c)}`, run: (s: EditorState) => s.setLang(c) })),
      ...(doc.languages?.others.length ? [{ id: "lang:main", group: "Languages", icon: "🌐", label: `Back to ${languageName(mainLanguage(doc))}`, keywords: "main original", run: (s: EditorState) => s.setLang(null) }] : []),
      { id: "map", group: "Do", icon: "🗺", label: "Site map: see, reorder and nest pages", keywords: "sitemap pages structure navigation tree order", run: (s) => s.setMapOpen(true) },
      { id: "menus", group: "Do", icon: "☰", label: "Update menus to match the site map", keywords: "navigation sync links dropdown", run: (s) => s.commit((d) => syncMenus(d)) },
      { id: "section", group: "Do", icon: "▤", label: "Add a section", keywords: "insert block library", run: (s) => s.setSectionsOpen(true) },
      { id: "style", group: "Do", icon: "🎨", label: "Site style: colors and fonts", keywords: "theme design look restyle palette brand", run: (s) => s.setStyleOpen(true) },
      { id: "tidytype", group: "Do", icon: "✨", label: "Tidy up typography (text styles everywhere)", keywords: "fonts sizes headings consistent type scale clean", run: (s) => {
        const n = s.tidyTypography();
        s.showDialog({ message: n ? `Tidied ${n} blocks: each now uses the text style that fits it. Undo with ⌘Z.` : "Everything already uses a text style." });
      } },
      { id: "textstyles", group: "Do", icon: "Aa", label: "Text styles: sizes for the whole site", keywords: "typography type scale headings body", run: (s) => s.setStyleOpen(true) },
      { id: "shuffle", group: "Do", icon: "🎲", label: "Shuffle the site's style", keywords: "random theme surprise ideas", run: (s) => {
        const kit = COLOR_KITS[Math.floor(Math.random() * COLOR_KITS.length)]!;
        const fonts = FONT_PAIRS[Math.floor(Math.random() * FONT_PAIRS.length)]!;
        s.restyleSite({ colors: kit, fonts });
      } },
      { id: "check", group: "Do", icon: "✓", label: "Check the site for problems", keywords: "accessibility seo broken links contrast", run: (s) => s.setCheckOpen(true) },
      { id: "preview", group: "Do", icon: "▶", label: "Preview the site", keywords: "test view play", run: (s) => s.setPreview(true) },
      { id: "edit", group: "Do", icon: "✎", label: "Back to editing", keywords: "stop preview", run: (s) => s.setPreview(false) },
      { id: "desktop", group: "View", icon: "🖥", label: "Show as a computer", keywords: "desktop device width", run: (s) => s.setDevice("desktop") },
      { id: "tablet", group: "View", icon: "▭", label: "Show as a tablet", keywords: "ipad device width", run: (s) => s.setDevice("tablet") },
      { id: "mobile", group: "View", icon: "📱", label: "Show as a phone", keywords: "mobile iphone device width", run: (s) => s.setDevice("mobile") },
      { id: "undo", group: "Do", icon: "↶", label: "Undo", hint: `${MOD}Z`, run: (s) => s.undo() },
      { id: "redo", group: "Do", icon: "↷", label: "Redo", hint: `⇧${MOD}Z`, run: (s) => s.redo() },
      ...(templatesAvailable ? [{ id: "templates", group: "Do", icon: "▦", label: "Start from a template", keywords: "gallery designs", run: (s: EditorState) => s.setTemplatesOpen(true) }] : []),
      ...(selectedId ? [
        { id: "dup", group: "Selected block", icon: "⧉", label: "Duplicate it", hint: `${MOD}D`, keywords: "copy clone", run: (s: EditorState) => s.duplicateSelected() },
        { id: "copy", group: "Selected block", icon: "⎘", label: "Copy it (to paste on any page)", hint: `${MOD}C`, run: (s: EditorState) => s.copySelected() },
        { id: "copystyle", group: "Selected block", icon: "🖌", label: "Copy its style", hint: `⌥${MOD}C`, keywords: "format painter look appearance", run: (s: EditorState) => s.copyStyle() },
        ...(hasStyleClip ? [
          { id: "pastestyle", group: "Selected block", icon: "🖌", label: "Paste the copied style here", hint: `⌥${MOD}V`, keywords: "format painter look apply", run: (s: EditorState) => { s.pasteStyle("one"); } },
          { id: "pastestyle-page", group: "Selected block", icon: "🖌", label: "Paste the copied style on every similar block on this page", keywords: "format painter match all same", run: (s: EditorState) => { s.pasteStyle("page"); } },
          { id: "pastestyle-site", group: "Selected block", icon: "🖌", label: "Paste the copied style on every similar block on the site", keywords: "format painter match all same everywhere", run: (s: EditorState) => { s.pasteStyle("site"); } },
        ] : []),
        { id: "up", group: "Selected block", icon: "↑", label: "Move it up", keywords: "earlier", run: (s: EditorState) => s.nudgeSelected(-1) },
        { id: "down", group: "Selected block", icon: "↓", label: "Move it down", keywords: "later", run: (s: EditorState) => s.nudgeSelected(1) },
        { id: "delete", group: "Selected block", icon: "✕", label: "Delete it", hint: "⌫", keywords: "remove", run: (s: EditorState) => s.deleteSelected() },
      ] : []),
      ...doc.pages.map((p) => ({ id: `go:${p.id}`, group: "Pages", icon: "📄", label: `Go to ${p.name}`, hint: p.path, keywords: "open page", run: (s: EditorState) => { if (s.returnPageId) s.finishComponent(); s.setPage(p.id); } })),
      ...(doc.components ?? []).flatMap((c) => [
        { id: `comp-add:${c.id}`, group: "Components", icon: "🧩", label: `Add ${c.name}`, keywords: "component reuse copy insert", run: (s: EditorState) => { s.addComponentCopy(c.id); } },
        { id: `comp-edit:${c.id}`, group: "Components", icon: "✎", label: `Edit the original ${c.name}`, keywords: "component change everywhere", run: (s: EditorState) => s.editComponent(c.id) },
      ]),
      ...(selectedId && doc.nodes[selectedId]?.type === "component" ? [
        { id: "detach", group: "Selected block", icon: "⛓", label: "Make this copy separate", keywords: "detach unlink component", run: (s: EditorState) => s.detachSelected() },
      ] : []),
      ...BLOCKS.map((b) => ({ id: `block:${b.type}`, group: "Add a block", icon: b.icon, label: b.label, keywords: "add insert block", run: (s: EditorState) => s.addNode(b.type) })),
      ...sectionPresets.map((p) => ({
        id: `sec:${p.id}`, group: "Add a section", icon: "▤", label: p.name, hint: p.category, keywords: "add insert section",
        run: (s: EditorState) => {
          const { rootId, nodes } = specToNodes(p.build(paletteFor(s.doc, s.pageId), s.doc.name || "Your business"));
          s.insertSection(rootId, nodes);
        },
      })),
      ...COLOR_KITS.map((k) => ({ id: `kit:${k.id}`, group: "Colors", icon: "●", label: `${k.name} colors`, keywords: "style theme palette restyle", run: (s: EditorState) => s.restyleSite({ colors: k }) })),
      ...MOTION_STYLES.map((m) => ({ id: `motion:${m.id}`, group: "Motion", icon: m.icon, label: `${m.name} motion`, hint: m.description, keywords: "animation animate movement effects scroll hover",
        run: (s: EditorState) => s.setMotion(m.id) })),
      ...FONT_PAIRS.map((f) => ({ id: `font:${f.id}`, group: "Fonts", icon: "Aa", label: `${f.name} fonts`, keywords: "typography typeface style", run: (s: EditorState) => s.restyleSite({ fonts: f }) })),
    ];
    return [...list, ...findable(doc)];
  }, [open, doc, selectedId, templatesAvailable, ai, media, hasStyleClip, hasCommentHost, hasGuide]);

  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = words.length
      ? commands.map((c) => ({ c, s: score(c, words) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).map((x) => x.c).slice(0, 40)
      : commands.filter((c) => c.group === "Do" || c.group === "Pages" || c.group === "Selected block");
    // ✨ Build a page from the words typed (when the host has AI)
    if (ai?.page && query.trim().split(/\s+/).length >= 2) {
      found.push({ id: "ai-page", group: "AI", icon: "✨", label: `Build a page: “${query.trim()}”`, keywords: "",
        run: (s) => { s.setPageIdea(query.trim()); s.setPagesOpen(true); } });
    }
    // Group headings in the order things first appear
    const order: string[] = [];
    for (const c of found) if (!order.includes(c.group)) order.push(c.group);
    return order.flatMap((g) => found.filter((c) => c.group === g));
  }, [commands, query, ai]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const run = (c: Command | undefined) => {
    if (!c) return;
    setOpen(false);
    c.run(store.getState());
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); run(results[active]); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  };

  let lastGroup = "";
  return (
    <div className="bs-modal-backdrop bs-command-backdrop" onClick={() => setOpen(false)}>
      <div className="bs-command" role="dialog" aria-modal="true" aria-label="Search and commands" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="bs-command-input"
          placeholder={ai?.page ? "Search, do anything, or describe a page to build…" : "Search or do anything…"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
          role="combobox"
          aria-expanded="true"
          aria-controls="bs-command-list"
          aria-activedescendant={results[active] ? `bs-cmd-${active}` : undefined}
        />
        <div className="bs-command-list" id="bs-command-list" role="listbox" ref={listRef}>
          {results.length === 0 && <p className="bs-hint" style={{ padding: 16 }}>Nothing matches “{query}”.</p>}
          {results.map((c, i) => {
            const heading = c.group !== lastGroup ? c.group : null;
            lastGroup = c.group;
            return (
              <div key={c.id}>
                {heading && <div className="bs-command-group">{heading}</div>}
                <button
                  type="button" id={`bs-cmd-${i}`} data-index={i} role="option" aria-selected={i === active}
                  className={`bs-command-item${i === active ? " is-active" : ""}`}
                  onMouseMove={() => setActive(i)} onClick={() => run(c)}
                >
                  <span className="bs-command-icon" aria-hidden>{c.icon}</span>
                  <span className="bs-command-label">{c.label}</span>
                  {c.hint && <span className="bs-command-hint">{c.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
        <footer className="bs-command-foot">↑↓ to move · Enter to choose · Esc to close</footer>
      </div>
    </div>
  );
}
