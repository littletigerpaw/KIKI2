import { componentUses, editableInside, findCollection, findComponent, itemBase, itemSlugs, pageOrComponent, type ComponentNode, type DesignNode } from "@kiki-studio/schema";
import { useEditor, useViewDoc } from "../context";
import { ImageUpload } from "./ImageFields";
import { Section, TextField } from "./fields";

const uses = (n: number) => (n === 1 ? "used once" : `used ${n} times`);

/** Left panel: the design's components, to add a copy or edit the original. */
export function ComponentsPanel() {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const addComponentCopy = useEditor((s) => s.addComponentCopy);
  const editComponent = useEditor((s) => s.editComponent);
  const showDialog = useEditor((s) => s.showDialog);
  const list = doc.components ?? [];
  if (!list.length) {
    return <p className="bs-hint bs-components-empty">Made a card or banner you'll use again? Select it and choose <strong>🧩 Make it a component</strong>. Change it once, and every copy updates.</p>;
  }
  return (
    <ul className="bs-components">
      {list.map((c) => (
        <li key={c.id} className={pageId === c.id ? "is-editing" : undefined}>
          <button type="button" className="bs-component-add" title="Add a copy to this page"
            onClick={() => { if (!addComponentCopy(c.id)) showDialog({ message: "A component can't go inside itself. Add it on a page or in another component." }); }}>
            <span aria-hidden>🧩</span>
            <span className="bs-component-name">{c.name}</span>
            <em>{uses(componentUses(doc, c.id).length)}</em>
          </button>
          <button type="button" className="bs-icon-btn" title={`Edit “${c.name}” (changes every copy)`} onClick={() => editComponent(c.id)}>✎</button>
        </li>
      ))}
    </ul>
  );
}

/** Over the canvas while a component's original is open. */
export function ComponentBanner() {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const finishComponent = useEditor((s) => s.finishComponent);
  const page = pageOrComponent(doc, pageId);
  if (!page?.component) return null;
  const n = componentUses(doc, page.id).length;
  return (
    <div className="bs-component-banner" role="status">
      <span>🧩 Editing <strong>{page.name}</strong>: changes show on {n === 1 ? "its 1 copy" : `all ${n} copies`}.</span>
      <button type="button" className="bs-btn is-primary" onClick={finishComponent}>Done</button>
    </div>
  );
}

/** Settings of a component's original (shown when nothing is selected while editing it). */
export function ComponentInspector({ componentId }: { componentId: string }) {
  const doc = useEditor((s) => s.doc);
  const renameComponent = useEditor((s) => s.renameComponent);
  const deleteComponent = useEditor((s) => s.deleteComponent);
  const finishComponent = useEditor((s) => s.finishComponent);
  const setPage = useEditor((s) => s.setPage);
  const select = useEditor((s) => s.select);
  const showDialog = useEditor((s) => s.showDialog);
  const c = findComponent(doc, componentId);
  if (!c) return null;
  const used = componentUses(doc, c.id);
  const where = (pid: string) => pageOrComponent(doc, pid)?.name ?? "?";
  return (
    <div className="bs-inspector">
      <div className="bs-inspector-head"><strong>🧩 Component</strong></div>
      <Section title="This component">
        <TextField label="Name" value={c.name} onChange={(name) => renameComponent(c.id, name)} />
        <p className="bs-hint" style={{ marginTop: 0 }}>Everything you change here shows on every copy. Each copy can still have its own words, links and photos.</p>
        <h4 className="bs-subhead">Where it's used</h4>
        {used.length === 0 && <p className="bs-hint" style={{ marginTop: 0 }}>Nowhere yet. Add it from Components on the left.</p>}
        {used.map((u) => (
          <button key={u.nodeId} type="button" className="bs-link-btn" onClick={() => { finishComponent(); setPage(u.pageId); select(u.nodeId); }}>
            {where(u.pageId)} →
          </button>
        ))}
        <div className="bs-row" style={{ marginTop: 8 }}>
          <button type="button" className="bs-btn is-primary" onClick={finishComponent}>Done</button>
          <button type="button" className="bs-btn is-danger"
            onClick={() => showDialog({
              message: `Delete the component “${c.name}”? ${used.length ? `Its ${used.length === 1 ? "copy stays" : `${used.length} copies stay`} on the page${used.length === 1 ? "" : "s"} as ordinary blocks.` : ""} You can undo with ⌘Z.`,
              okLabel: "Delete component", danger: true, onOk: () => deleteComponent(c.id),
            })}>
            Delete component
          </button>
        </div>
      </Section>
    </div>
  );
}

const blockName = (n: DesignNode, i: number) =>
  n.type === "heading" ? `Heading ${i}` : n.type === "text" ? `Text ${i}` : n.type === "button" ? `Button ${i}` : `Photo ${i}`;

/** A copy: which component, its own words/links/photos, edit the original, or make it separate. */
export function CopyFields({ node }: { node: ComponentNode }) {
  const doc = useViewDoc();
  const editComponent = useEditor((s) => s.editComponent);
  const detachSelected = useEditor((s) => s.detachSelected);
  const setOverride = useEditor((s) => s.setOverride);
  const c = findComponent(doc, node.props.componentId);
  if (!c) return <p className="bs-upload-error">This copy's component was deleted. Delete the copy, or undo (⌘Z).</p>;
  const o = node.props.overrides ?? {};
  const count: Record<string, number> = {};
  const inside = editableInside(doc, c.id);
  const n = componentUses(doc, c.id).length;
  return (
    <>
      <p className="bs-hint" style={{ marginTop: 0 }}>A copy of <strong>🧩 {c.name}</strong> ({n === 1 ? "the only copy" : `1 of ${n} copies`}). Its design comes from the original.</p>
      <div className="bs-row">
        <button type="button" className="bs-btn is-primary" onClick={() => editComponent(c.id)}>✎ Edit the original</button>
        <button type="button" className="bs-btn" onClick={detachSelected} title="Turn this copy into ordinary blocks you can change on their own">Make separate</button>
      </div>
      {inside.length > 0 && <h4 className="bs-subhead">This copy's own words and photos</h4>}
      {inside.map((b) => {
        count[b.type] = (count[b.type] ?? 0) + 1;
        const own = o[b.id];
        const label = blockName(b, count[b.type]!);
        const reset = own ? <button type="button" className="bs-link-btn" onClick={() => setOverride(node.id, b.id, null)}>↺ Same as original</button> : null;
        if (b.type === "heading" || b.type === "text") {
          return (
            <div key={b.id}>
              <TextField label={label} multiline={b.type === "text"} value={own?.text ?? b.props.text} onChange={(text) => setOverride(node.id, b.id, { text })} />
              {reset}
            </div>
          );
        }
        if (b.type === "button") {
          return (
            <div key={b.id}>
              <TextField label={`${label}: words`} value={own?.label ?? b.props.label} onChange={(label) => setOverride(node.id, b.id, { label })} />
              <TextField label={`${label}: link`} value={own?.href ?? b.props.href} onChange={(href) => setOverride(node.id, b.id, { href })} />
              {reset}
            </div>
          );
        }
        if (b.type === "image") {
          return (
            <div key={b.id}>
              <span className="bs-field-label">{label}</span>
              <ImageUpload src={own?.src ?? b.props.src} onChange={(src) => setOverride(node.id, b.id, { src })} />
              <TextField label="What the photo shows" value={own?.alt ?? b.props.alt} onChange={(alt) => setOverride(node.id, b.id, { alt })} />
              {reset}
            </div>
          );
        }
        return null;
      })}
    </>
  );
}

/** Over the canvas on an item page: it's shown for every item; pick which one to preview. */
export function ItemPageBanner() {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const previewItem = useEditor((s) => s.previewItem);
  const setPreviewItem = useEditor((s) => s.setPreviewItem);
  const openContent = useEditor((s) => s.openContent);
  const page = doc.pages.find((p) => p.id === pageId);
  const c = page?.collection ? findCollection(doc, page.collection) : undefined;
  if (!page || !c) return null;
  const slugs = itemSlugs(c);
  const current = previewItem[page.id] ?? c.items[0]?.id;
  return (
    <div className="bs-component-banner bs-item-banner" role="status">
      <span>🗂 Every “{c.name}” item gets this page, at <code>{itemBase(page)}/{slugs.get(current ?? "") ?? "…"}</code>. Design it once; the words and photos come from each item.</span>
      <span className="bs-row" style={{ gap: 6, alignItems: "center" }}>
        <label className="bs-hint" style={{ margin: 0 }}>Preview with
          <select className="bs-input" style={{ width: "auto", marginLeft: 6 }} value={current ?? ""} onChange={(e) => setPreviewItem(page.id, e.target.value)}>
            {c.items.map((it) => <option key={it.id} value={it.id}>{it.values[c.fields.find((f) => f.type === "text")?.key ?? ""] || slugs.get(it.id)}</option>)}
          </select>
        </label>
        <button type="button" className="bs-btn" onClick={() => openContent(c.id)}>Edit items</button>
      </span>
    </div>
  );
}
