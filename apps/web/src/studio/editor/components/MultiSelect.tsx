/**
 * Several blocks selected (shift-click or ⌘-click on the page or in Layers): act on them together (duplicate, copy,
 * delete, group into a section, paste a copied style) and change the settings they share in one undo step.
 */
import { canUngroup, groupProblem, topmost, type DesignNode, type Style } from "@kiki-studio/schema";
import { useEditor, useEditorStore, useHost } from "../context";
import { selectedIds } from "../store";
import { nodeLabel } from "./Palette";
import { CheckField, ColorField, NumberField, Section, SelectField } from "./fields";

/** The one value all these blocks share, or undefined when they differ ("mixed"). */
function shared<K extends keyof Style>(nodes: DesignNode[], key: K): Style[K] | undefined {
  const first = JSON.stringify(nodes[0]?.style[key] ?? null);
  return nodes.every((n) => JSON.stringify(n.style[key] ?? null) === first) ? nodes[0]?.style[key] : undefined;
}

export function MultiInspector() {
  const store = useEditorStore();
  const doc = useEditor((s) => s.doc);
  const selectedId = useEditor((s) => s.selectedId);
  const multi = useEditor((s) => s.multi);
  const hasClip = useEditor((s) => !!s.clipboard);
  const styleClip = useEditor((s) => s.styleClip);
  const { plugins } = useHost();
  const ids = selectedIds({ doc, selectedId, multi });
  const top = topmost(doc, ids);
  const nodes = top.map((id) => doc.nodes[id]!).filter(Boolean);
  const s = store.getState();
  const setAll = (patch: Partial<Style>) => s.setStyleMany(top, patch);
  const problem = groupProblem(doc, ids);
  const group = (dir: "row" | "column") => { const why = s.groupSelected(dir); if (why) s.showDialog({ message: why }); };
  const align = shared(nodes, "textAlign");

  return (
    <div className="bs-inspector">
      <div className="bs-inspector-head">
        <strong>{ids.length} blocks selected</strong>
        <div className="bs-actions">
          <button type="button" title="Duplicate them all (⌘D)" onClick={s.duplicateSelected}>⧉</button>
          <button type="button" title="Copy them all (⌘C), then paste anywhere, even on another page" onClick={s.copySelected}>⎘</button>
          {hasClip && <button type="button" title="Paste (⌘V) after the last one" onClick={s.paste}>📋</button>}
          <button type="button" title="Delete them all (⌫)" className="is-danger" onClick={() => s.showDialog({ message: `Delete these ${top.length} blocks? (Undo brings them back.)`, okLabel: "Delete", danger: true, onOk: s.deleteSelected })}>✕</button>
        </div>
      </div>

      <div className="bs-multi-list" role="list" aria-label="Selected blocks">
        {ids.map((id) => {
          const n = doc.nodes[id];
          if (!n) return null;
          return (
            <span key={id} role="listitem" className={`bs-multi-chip${id === selectedId ? " is-main" : ""}`}>
              <button type="button" className="bs-link" title="Select only this block" onClick={() => s.select(id)}>{nodeLabel(n, plugins, doc)}</button>
              <button type="button" className="bs-link" aria-label={`Take ${nodeLabel(n, plugins, doc)} out of the selection`} title="Take it out of the selection" onClick={() => s.toggleSelect(id)}>✕</button>
            </span>
          );
        })}
      </div>
      <p className="bs-hint">Shift-click (or ⌘-click) blocks on the page or in Layers to add or take them out. Esc clears.</p>

      <Section title="Together">
        <div className="bs-row">
          <button type="button" className="bs-btn" disabled={!!problem} title={problem ?? "Put them in a new section, side by side (they stack on phones)"} onClick={() => group("row")}>⬌ Group side by side</button>
          <button type="button" className="bs-btn" disabled={!!problem} title={problem ?? "Put them in a new section, one under another"} onClick={() => group("column")}>⬍ Group in a column</button>
        </div>
        {problem && <p className="bs-hint">{problem}</p>}
        {styleClip && (
          <button type="button" className="bs-btn" onClick={() => s.pasteStyle("one")}>🖌 Paste the copied style onto all {top.length}</button>
        )}
      </Section>

      <Section title="Style (all of them)">
        <p className="bs-hint" style={{ marginTop: 0 }}>Blank means they differ; setting it changes them all (one undo step).</p>
        <ColorField label="Text color" value={shared(nodes, "color")} onChange={(color) => setAll({ color })} />
        <ColorField label="Background" value={shared(nodes, "backgroundColor")} onChange={(backgroundColor) => setAll({ backgroundColor })} />
        <SelectField label="Text alignment" value={align ?? ("" as never)}
          options={[...(align ? [] : [{ value: "" as never, label: "Mixed" }]), { value: "left" as const, label: "Left" }, { value: "center" as const, label: "Center" }, { value: "right" as const, label: "Right" }, { value: "justify" as const, label: "Justified" }]}
          onChange={(textAlign) => setAll({ textAlign: textAlign || undefined })} />
        {nodes.some((n) => n.type === "button") && <p className="bs-hint" style={{ marginTop: 0 }}>Buttons keep their words centered; their place comes from their section's alignment.</p>}
        <div className="bs-row">
          <NumberField label="Padding" min={0} max={200} value={shared(nodes, "padding")} onChange={(padding) => setAll({ padding, paddingX: undefined, paddingY: undefined })} />
          <NumberField label="Corner radius" min={0} max={200} value={shared(nodes, "borderRadius")} onChange={(borderRadius) => setAll({ borderRadius })} />
        </div>
        <CheckField label="Hide on phones" checked={nodes.every((n) => n.style.hideOnMobile)} onChange={(on) => setAll({ hideOnMobile: on || undefined })} />
        <CheckField label="Hide on computers" checked={nodes.every((n) => n.style.hideOnDesktop)} onChange={(on) => setAll({ hideOnDesktop: on || undefined })} />
      </Section>
    </div>
  );
}

/** "Ungroup" for a selected section: its blocks go where it was. */
export function UngroupButton({ node }: { node: DesignNode }) {
  const doc = useEditor((s) => s.doc);
  const ungroup = useEditor((s) => s.ungroupSelected);
  if (!canUngroup(doc, node.id)) return null;
  return <button type="button" title="Ungroup: take this section apart, its blocks go where it was" onClick={ungroup}>⇱</button>;
}
