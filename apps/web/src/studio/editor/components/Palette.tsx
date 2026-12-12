import type { DesignNode, NodeType } from "@kiki-studio/schema";
import { useEditor, useHost, type PluginDefinition } from "../context";

export const BLOCKS: { type: NodeType; label: string; icon: string }[] = [
  { type: "container", label: "Section", icon: "▢" },
  { type: "heading", label: "Heading", icon: "H" },
  { type: "text", label: "Text", icon: "¶" },
  { type: "button", label: "Button", icon: "⏵" },
  { type: "image", label: "Image", icon: "▨" },
  { type: "menu", label: "Menu", icon: "☰" },
];

export function blockLabel(type: NodeType): string {
  return BLOCKS.find((b) => b.type === type)?.label ?? type;
}

/** A node's name in the layers list and inspector (plugin blocks use the host's label). */
export function nodeLabel(node: DesignNode, plugins: PluginDefinition[] | undefined): string {
  if (node.type !== "plugin") return blockLabel(node.type);
  return plugins?.find((p) => p.kind === node.props.kind)?.label ?? node.props.kind;
}

/** Blocks the user can drag onto the canvas (or click to add). */
export function Palette() {
  const addNode = useEditor((s) => s.addNode);
  const setDrag = useEditor((s) => s.setDrag);
  const { plugins, pluginsTitle } = useHost();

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
