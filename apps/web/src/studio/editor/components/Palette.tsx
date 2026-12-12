import type { NodeType } from "@bstudio/schema";
import { useEditor } from "../context";

export const BLOCKS: { type: NodeType; label: string; icon: string }[] = [
  { type: "container", label: "Section", icon: "▢" },
  { type: "heading", label: "Heading", icon: "H" },
  { type: "text", label: "Text", icon: "¶" },
  { type: "button", label: "Button", icon: "⏵" },
  { type: "image", label: "Image", icon: "▨" },
];

export function blockLabel(type: NodeType): string {
  return BLOCKS.find((b) => b.type === type)?.label ?? type;
}

/** Blocks the user can drag onto the canvas (or click to add). */
export function Palette() {
  const addNode = useEditor((s) => s.addNode);
  const setDrag = useEditor((s) => s.setDrag);

  return (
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
  );
}
