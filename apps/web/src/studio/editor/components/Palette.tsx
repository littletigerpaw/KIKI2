import { findComponent, type DesignDocument, type DesignNode, type NodeType } from "@kiki-studio/schema";
import { rootOf } from "../store";
import { useEditor, useEditorStore, useHost, type PluginDefinition } from "../context";

export const BLOCKS: { type: NodeType; label: string; icon: string }[] = [
  { type: "container", label: "Section", icon: "▢" },
  { type: "heading", label: "Heading", icon: "H" },
  { type: "text", label: "Text", icon: "¶" },
  { type: "button", label: "Button", icon: "⏵" },
  { type: "image", label: "Image", icon: "▨" },
  { type: "gallery", label: "Gallery", icon: "▦" },
  { type: "menu", label: "Menu", icon: "☰" },
  { type: "quote", label: "Testimonial", icon: "❝" },
  { type: "logos", label: "Logo strip", icon: "◫" },
  { type: "list", label: "List", icon: "✓" },
  { type: "steps", label: "Steps", icon: "①" },
  { type: "ticker", label: "Scrolling text", icon: "⇠" },
  { type: "stat", label: "Number", icon: "#" },
  { type: "progress", label: "Progress bar", icon: "▬" },
  { type: "table", label: "Table", icon: "▤" },
  { type: "compare", label: "Before / after", icon: "◧" },
  { type: "form", label: "Contact form", icon: "✉" },
  { type: "slideshow", label: "Slideshow", icon: "⇆" },
  { type: "faq", label: "FAQ", icon: "?" },
  { type: "countdown", label: "Countdown", icon: "⏱" },
  { type: "video", label: "Video", icon: "▶" },
  { type: "map", label: "Map", icon: "⌖" },
  { type: "embed", label: "Embed", icon: "</>" },
  { type: "collection", label: "Collection list", icon: "🗂" },
  { type: "social", label: "Social links", icon: "@" },
  { type: "search", label: "Search box", icon: "🔍" },
  { type: "divider", label: "Divider", icon: "—" },
  { type: "spacer", label: "Spacer", icon: "↕" },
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

/** Blocks the user can drag onto the canvas (or click to add). */
export function Palette() {
  const addNode = useEditor((s) => s.addNode);
  const setDrag = useEditor((s) => s.setDrag);
  const editorStore = useEditorStore();
  const { plugins, pluginsTitle } = useHost();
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

  return (
    <>
    <div className="bs-palette">
      {BLOCKS.map((block) => (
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
      ))}
      <button type="button" className="bs-palette-item" title="A pop-up you design like a section. It opens from a button, or by itself."
        onClick={addPopup}>
        <span className="bs-palette-icon" aria-hidden>❐</span>
        Pop-up
      </button>
    </div>
    {plugins && plugins.length > 0 && (
      <>
        <h2 className="bs-panel-title">{pluginsTitle ?? "More blocks"}</h2>
        <div className="bs-palette">
          {plugins.map((p) => {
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
