import { useState } from "react";
import { findComponent, type DesignDocument, type DesignNode, type NodeType } from "@kiki-studio/schema";
import { rootOf } from "../store";
import { useEditor, useEditorStore, useHost, type PluginDefinition } from "../context";

/** Groups in BLOCKS, in order. */
export const BLOCK_GROUPS = ["Basics", "Photos and media", "Lists and numbers", "Social proof", "Interactive"] as const;
type Group = (typeof BLOCK_GROUPS)[number];

/** Every block in BLOCKS: its group, and other words people search for it by. */
export const BLOCKS: { type: NodeType; label: string; icon: string; group: Group; words?: string }[] = [
  { type: "container", label: "Section", icon: "▢", group: "Basics", words: "container box row column group layout wrapper" },
  { type: "heading", label: "Heading", icon: "H", group: "Basics", words: "title headline h1 h2" },
  { type: "text", label: "Text", icon: "¶", group: "Basics", words: "paragraph words writing copy" },
  { type: "button", label: "Button", icon: "⏵", group: "Basics", words: "link call to action cta book" },
  { type: "image", label: "Image", icon: "▨", group: "Basics", words: "photo picture logo" },
  { type: "menu", label: "Menu", icon: "☰", group: "Basics", words: "navigation nav header links" },
  { type: "icon", label: "Icon", icon: "☆", group: "Basics", words: "icons symbol pictogram glyph line icon phone star heart" },
  { type: "divider", label: "Divider", icon: "—", group: "Basics", words: "line separator rule" },
  { type: "spacer", label: "Spacer", icon: "↕", group: "Basics", words: "space gap empty" },
  { type: "gallery", label: "Gallery", icon: "▦", group: "Photos and media", words: "photos pictures grid masonry lightbox portfolio" },
  { type: "compare", label: "Before / after", icon: "◧", group: "Photos and media", words: "before after comparison slider makeover transformation" },
  { type: "slideshow", label: "Slideshow", icon: "⇆", group: "Photos and media", words: "carousel slider photos" },
  { type: "video", label: "Video", icon: "▶", group: "Photos and media", words: "youtube vimeo film movie" },
  { type: "map", label: "Map", icon: "⌖", group: "Photos and media", words: "google maps address location directions" },
  { type: "embed", label: "Embed", icon: "</>", group: "Photos and media", words: "iframe code calendly spotify widget html" },
  { type: "list", label: "List", icon: "✓", group: "Lists and numbers", words: "bullets bullet points checklist ticks included" },
  { type: "toc", label: "Contents", icon: "☰", group: "Lists and numbers", words: "table of contents on this page jump links index outline sections menu headings" },
  { type: "plans", label: "Price plans", icon: "💲", group: "Lists and numbers", words: "pricing prices plans packages memberships tiers subscription cost rates" },
  { type: "steps", label: "Steps", icon: "①", group: "Lists and numbers", words: "how it works process timeline history story" },
  { type: "table", label: "Table", icon: "▤", group: "Lists and numbers", words: "opening hours price list timetable spreadsheet" },
  { type: "stat", label: "Number", icon: "#", group: "Lists and numbers", words: "stats counter count up statistics" },
  { type: "progress", label: "Progress bar", icon: "▬", group: "Lists and numbers", words: "skill bar percentage goal" },
  { type: "collection", label: "Collection list", icon: "🗂", group: "Lists and numbers", words: "team services cms content cards items" },
  { type: "quote", label: "Testimonial", icon: "❝", group: "Social proof", words: "review quote stars rating customer feedback" },
  { type: "logos", label: "Logo strip", icon: "◫", group: "Social proof", words: "logos partners sponsors press as seen in brands" },
  { type: "social", label: "Social links", icon: "@", group: "Social proof", words: "instagram facebook tiktok whatsapp youtube icons" },
  { type: "share", label: "Share buttons", icon: "⇪", group: "Social proof", words: "share this page share buttons whatsapp facebook copy link send to a friend" },
  { type: "form", label: "Contact form", icon: "✉", group: "Interactive", words: "form contact enquiry sign up questions email" },
  { type: "faq", label: "FAQ", icon: "?", group: "Interactive", words: "questions answers accordion" },
  { type: "countdown", label: "Countdown", icon: "⏱", group: "Interactive", words: "timer launch countdown date" },
  { type: "ticker", label: "Scrolling text", icon: "⇠", group: "Interactive", words: "marquee ticker moving banner announcement" },
  { type: "search", label: "Search box", icon: "🔍", group: "Interactive", words: "search find" },
];

export function blockLabel(type: NodeType): string {
  if (type === "component") return "Component";
  return BLOCKS.find((b) => b.type === type)?.label ?? type;
}

/** A node's name in the layers list and inspector (plugin blocks use the host's label). */
export function nodeLabel(node: DesignNode, plugins: PluginDefinition[] | undefined, doc?: DesignDocument): string {
  if (node.type === "container" && node.props.popup) return "Pop-up";
  if (node.type === "component") return `🧩 ${(doc && findComponent(doc, node.props.componentId)?.name) || "Component"}`;
  if (node.type !== "plugin") return blockLabel(node.type);
  return plugins?.find((p) => p.kind === node.props.kind)?.label ?? node.props.kind;
}

/**
 * Whether every searched word is in the text: inside it ("hour" in "opening hours"), or starting with one of its
 * words ("booking" finds "Book", "photos" finds "photo").
 */
export function blockMatches(text: string, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (text: string) => blockMatches(text, query);
  const t = text.toLowerCase();
  const tokens = t.split(/[^a-z0-9]+/).filter((x) => x.length >= 3);
  return words.every((w) => t.includes(w) || tokens.some((x) => w.startsWith(x)));
}

/** Blocks the user can drag onto the canvas (or click to add). */
export function Palette() {
  const addNode = useEditor((s) => s.addNode);
  const setDrag = useEditor((s) => s.setDrag);
  const editorStore = useEditorStore();
  const { plugins, pluginsTitle } = useHost();
  const askGuide = useEditor((s) => s.askGuide);
  const [query, setQuery] = useState("");
  const addPopup = () => {
    // A pop-up is a section with pop-up settings; it starts with a heading, a line of text and a button
    const s = editorStore.getState();
    const root = rootOf(s.doc, s.pageId);
    s.addNode("container", root);
    const id = editorStore.getState().selectedId!;
    s.setProps(id, { direction: "column", gap: 14, align: "center", popup: { name: "Special offer", opens: "delay", delay: 5, once: true, size: "medium", position: "center" } });
    s.setStyle(id, { backgroundColor: "#ffffff", color: "#111827", padding: 36, borderRadius: 16, textAlign: "center" });
    s.addNode("heading", id);
    editorStore.getState().setProps(editorStore.getState().selectedId!, { text: "Get 10% off your first visit" });
    s.addNode("text", id);
    editorStore.getState().setProps(editorStore.getState().selectedId!, { text: "Join our list and we'll send your code." });
    s.addNode("button", id);
    editorStore.getState().setProps(editorStore.getState().selectedId!, { label: "Claim my offer", variant: "solid", shape: "pill" });
    editorStore.getState().select(id);
  };

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (text: string) => blockMatches(text, query);
  const shown = BLOCKS.filter((b) => !words.length || hits(`${b.label} ${b.words ?? ""}`));
  const popupShown = !words.length || hits("pop-up popup modal overlay offer window");
  const pluginsShown = (plugins ?? []).filter((p) => !words.length || hits(`${p.label} ${p.description ?? ""} ${p.kind}`));
  const nothing = words.length > 0 && !shown.length && !popupShown && !pluginsShown.length;
  const item = (block: (typeof BLOCKS)[number]) => (
        <button
          key={block.type}
          type="button"
          className="bs-palette-item"
          draggable
          title={`Drag onto the canvas, or click to add a ${block.label}`}
          onClick={() => addNode(block.type)}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "copy";
            e.dataTransfer.setData("text/plain", block.type); // Firefox needs data set to start a drag
            setDrag({ kind: "new", type: block.type });
          }}
          onDragEnd={() => setDrag(null)}
        >
          <span className="bs-palette-icon" aria-hidden>
            {block.icon}
          </span>
          {block.label}
        </button>
  );
  const popup = (
    <button key="popup" type="button" className="bs-palette-item" title="A pop-up you design like a section. It opens from a button, or by itself."
      onClick={addPopup}>
      <span className="bs-palette-icon" aria-hidden>❐</span>
      Pop-up
    </button>
  );

  return (
    <>
    <div className="bs-palette-search">
      <input className="bs-input" type="search" value={query} placeholder="🔍 Find a block" aria-label="Find a block"
        onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && query) { e.stopPropagation(); setQuery(""); } }} />
    </div>
    {nothing && (
      <p className="bs-hint bs-palette-none">
        No block matches “{query.trim()}”.{" "}
        <button type="button" className="bs-link" onClick={() => askGuide(`How do I add ${query.trim()}?`)}>🧭 Ask the Guide</button>
      </p>
    )}
    {BLOCK_GROUPS.map((g) => {
      const blocks = shown.filter((b) => b.group === g);
      const withPopup = g === "Interactive" && popupShown;
      if (!blocks.length && !withPopup) return null;
      return (
        <section key={g} className="bs-palette-group" aria-label={g}>
          <h3 className="bs-palette-head">{g}</h3>
          <div className="bs-palette">
            {blocks.map(item)}
            {withPopup && popup}
          </div>
        </section>
      );
    })}
    {pluginsShown.length > 0 && (
      <>
        <h2 className="bs-panel-title">{pluginsTitle ?? "More blocks"}</h2>
        <div className="bs-palette">
          {pluginsShown.map((p) => {
            const init = { kind: p.kind, settings: p.defaults };
            return (
              <button
                key={p.kind}
                type="button"
                className="bs-palette-item"
                draggable
                title={p.description ?? `Drag onto the canvas, or click to add ${p.label}`}
                onClick={() => addNode("plugin", undefined, undefined, init)}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "copy";
                  e.dataTransfer.setData("text/plain", p.kind);
                  setDrag({ kind: "new", type: "plugin", plugin: init });
                }}
                onDragEnd={() => setDrag(null)}
              >
                <span className="bs-palette-icon" aria-hidden>
                  {p.icon}
                </span>
                {p.label}
              </button>
            );
          })}
        </div>
      </>
    )}
    </>
  );
}
