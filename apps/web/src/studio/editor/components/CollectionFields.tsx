import { bindingCollection, collectionPage, findCollection, type CollectionNode, type DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { NumberField, SelectField, TextField } from "./fields";

/** A collection list's settings: which collection, columns, sort, how many, and the words when it's empty. */
export function CollectionFields({ node }: { node: CollectionNode }) {
  const doc = useEditor((s) => s.doc);
  const setProps = useEditor((s) => s.setProps);
  const connectList = useEditor((s) => s.connectList);
  const openContent = useEditor((s) => s.openContent);
  const createCollection = useEditor((s) => s.createCollection);
  const select = useEditor((s) => s.select);
  const p = node.props;
  const c = findCollection(doc, p.collectionId);
  const fields = c?.fields ?? [];
  return (
    <>
      <SelectField label="Shows the collection" value={p.collectionId || ""}
        options={[{ value: "", label: "Choose…" }, ...(doc.collections ?? []).map((x) => ({ value: x.id, label: `${x.name} (${x.items.length})` })), { value: "__new", label: "＋ New collection…" }]}
        onChange={(v) => {
          if (v === "__new") { const id = createCollection("team"); connectList(node.id, id); openContent(id); }
          else if (v) connectList(node.id, v);
        }} />
      {c && (
        <>
          <div className="bs-row">
            <button type="button" className="bs-btn is-primary" onClick={() => openContent(c.id)}>🗂 Edit the {c.items.length} items</button>
            <button type="button" className="bs-btn" onClick={() => select(p.templateId)} title="Change how every card looks">Card design</button>
          </div>
          <div className="bs-row">
            <SelectField label="Columns (computers)" value={p.columns} options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))} onChange={(columns) => setProps(node.id, { columns })} />
            <NumberField label="Space between" min={0} max={80} value={p.gap} onChange={(gap) => setProps(node.id, { gap: gap ?? 24 })} />
          </div>
          <SelectField label="Order" value={p.sort ?? ""}
            options={[{ value: "", label: "As in the collection" }, ...fields.flatMap((f) => [{ value: f.key, label: `${f.label}: A→Z / smallest first` }, { value: `-${f.key}`, label: `${f.label}: Z→A / largest first` }])]}
            onChange={(sort) => setProps(node.id, { sort: sort || undefined })} />
          <NumberField label="Show at most (blank = all)" min={1} max={500} value={p.limit} onChange={(limit) => setProps(node.id, { limit: limit || undefined })} />
          <TextField label="When there's nothing to show" value={p.empty ?? ""} onChange={(empty) => setProps(node.id, { empty: empty || undefined })} />
          <p className="bs-hint" style={{ marginTop: 0 }}>Click any card on the page to change the design of all of them. Phones show one card per row.</p>
        </>
      )}
    </>
  );
}

const PROPS: Record<string, { prop: "text" | "label" | "href" | "src" | "alt"; label: string; types: string[] }[]> = {
  heading: [{ prop: "text", label: "Shows the field", types: ["text", "longtext", "number"] }],
  text: [{ prop: "text", label: "Shows the field", types: ["text", "longtext", "number"] }],
  button: [{ prop: "label", label: "Button words from", types: ["text", "number"] }, { prop: "href", label: "Goes to the field", types: ["link"] }],
  image: [{ prop: "src", label: "Photo from the field", types: ["image"] }, { prop: "alt", label: "Description from", types: ["text", "longtext"] }],
};

/** A block in a list's card design: which of the item's fields it shows. */
export function BindField({ node }: { node: DesignNode }) {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const openContent = useEditor((s) => s.openContent);
  const c = bindingCollection(doc, node.id);
  const props = PROPS[node.type];
  if (!c || !props) return null;
  const hasItemPage = !!collectionPage(doc, c.id);
  const set = (prop: string, key: string) => commit((d) => {
    const n = d.nodes[node.id]!;
    const bind = { ...(n.bind ?? {}) } as Record<string, string>;
    if (key) bind[prop] = key; else delete bind[prop];
    return { ...d, nodes: { ...d.nodes, [node.id]: { ...n, bind: Object.keys(bind).length ? bind : undefined } as DesignNode } };
  });
  return (
    <div className="bs-bind">
      <span className="bs-field-label">🗂 For every “{c.name}” item</span>
      {props.map((p) => (
        <SelectField key={p.prop} label={p.label} value={(node.bind as Record<string, string> | undefined)?.[p.prop] ?? ""}
          options={[{ value: "", label: "Nothing (the same for every item)" },
            ...(p.prop === "href" && hasItemPage ? [{ value: "@url", label: "Its own page" }] : []),
            ...c.fields.filter((f) => p.types.includes(f.type)).map((f) => ({ value: f.key, label: f.label }))]}
          onChange={(key) => set(p.prop, key)} />
      ))}
      <button type="button" className="bs-link-btn" onClick={() => openContent(c.id)}>Edit the items →</button>
    </div>
  );
}
