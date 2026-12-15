import { useEffect, useState } from "react";
import { COLLECTION_PRESETS, FIELD_TYPES, collectionPage, createId, languageName, setTranslations, fieldKey, findCollection, updateCollection, type Collection, type CollectionField, type CollectionItem } from "@kiki-studio/schema";
import { useEditor, useViewDoc } from "../context";
import { ImageUpload } from "./ImageFields";

const TYPE_LABELS: Record<CollectionField["type"], string> = { text: "Text", longtext: "Long text", image: "Photo", link: "Link", number: "Number" };

/**
 * 🗂 Content: the site's collections (team members, services, testimonials…). Pick one on the left; edit its items
 * like a simple spreadsheet (one row each, photos too) and its fields. Lists on the pages update as you type.
 */
export function ContentPanel() {
  const open = useEditor((s) => s.contentOpen);
  const close = useEditor((s) => s.closeContent);
  const openContent = useEditor((s) => s.openContent);
  const focus = useEditor((s) => s.contentFocus);
  const doc = useEditor((s) => s.doc);
  const view = useViewDoc(); // the words in the language being edited
  const lang = useEditor((s) => s.lang);
  const commit = useEditor((s) => s.commit);
  const createCollection = useEditor((s) => s.createCollection);
  const showDialog = useEditor((s) => s.showDialog);
  const makeItemPages = useEditor((s) => s.makeItemPages);
  const setPage = useEditor((s) => s.setPage);
  const [picking, setPicking] = useState(false);
  const [tab, setTab] = useState<"items" | "fields">("items");

  useEffect(() => {
    if (!open) return;
    setPicking(!doc.collections?.length);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".bs-dialog") && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;

  const c = findCollection(doc, focus ?? undefined) ?? doc.collections?.[0];
  const change = (fn: (x: Collection) => Collection, key?: string) => c && commit((d) => updateCollection(d, c.id, fn), key);
  const setItem = (id: string, k: string, v: string) => {
    const type = c?.fields.find((f) => f.key === k)?.type;
    // Another language: words become translations (photos, links and numbers are shared by every language)
    if (lang && c && (type === "text" || type === "longtext")) return commit((d) => setTranslations(d, lang, [{ itemRef: `${c.id}/${id}`, key: k, text: v }]), `coltr:${lang}:${c.id}:${id}:${k}`);
    change((x) => ({ ...x, items: x.items.map((it) => (it.id === id ? { ...it, values: { ...it.values, [k]: v } } : it)) }), `col:${c?.id}:${id}:${k}`);
  };
  const shownItems = lang && c ? findCollection(view, c.id)?.items ?? c.items : c?.items ?? [];
  const move = (i: number, dir: -1 | 1) => change((x) => {
    const items = [...x.items];
    const j = i + dir;
    if (j < 0 || j >= items.length) return x;
    [items[i], items[j]] = [items[j]!, items[i]!];
    return { ...x, items };
  });
  const usedBy = (id: string) => Object.values(doc.nodes).filter((n) => n.type === "collection" && n.props.collectionId === id).length;

  return (
    <div className="bs-modal-backdrop" onClick={close}>
      <div className="bs-modal bs-content" role="dialog" aria-modal="true" aria-label="Content" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">🗂 Content</h2>
            <p className="bs-modal-sub">Lists of things your site shows many of. Edit them here and every collection list on your pages updates.</p>
          </div>
          <button type="button" className="bs-btn" onClick={close} aria-label="Close">✕</button>
        </header>
        <div className="bs-content-body">
          <nav className="bs-content-nav" aria-label="Collections">
            {(doc.collections ?? []).map((x) => (
              <button key={x.id} type="button" className={`bs-history-item${c?.id === x.id && !picking ? " is-active" : ""}`} onClick={() => { setPicking(false); openContent(x.id); }}>
                <strong>{x.name}</strong><em>{x.items.length} item{x.items.length === 1 ? "" : "s"}{usedBy(x.id) ? ` · on ${usedBy(x.id)} list${usedBy(x.id) === 1 ? "" : "s"}` : ""}</em>
              </button>
            ))}
            <button type="button" className={`bs-btn${picking ? " is-active" : ""}`} style={{ width: "100%" }} onClick={() => setPicking(true)}>＋ New collection</button>
          </nav>
          <div className="bs-content-main">
            {picking || !c ? (
              <>
                <p className="bs-hint" style={{ marginTop: 0 }}>Start from one of these (with a few sample items to replace) or a blank list:</p>
                <div className="bs-content-presets">
                  {COLLECTION_PRESETS.map((p) => (
                    <button key={p.id} type="button" className="bs-pair" onClick={() => { createCollection(p.id); setPicking(false); setTab("items"); }}>
                      <span className="bs-motion-icon" aria-hidden>{p.icon}</span>
                      <span className="bs-pair-text"><strong>{p.name}</strong><em>{p.fields.map((f) => f.label).join(" · ")}</em></span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="bs-row" style={{ alignItems: "flex-end", gap: 8 }}>
                  <label className="bs-field" style={{ flex: 1 }}>
                    <span className="bs-field-label">Collection name</span>
                    <input className="bs-input" value={c.name} maxLength={60} onChange={(e) => change((x) => ({ ...x, name: e.target.value }), `colname:${c.id}`)} />
                  </label>
                  <div className="bs-segmented" role="group" aria-label="Edit">
                    <button type="button" className={tab === "items" ? "is-active" : ""} onClick={() => setTab("items")}>Items ({c.items.length})</button>
                    <button type="button" className={tab === "fields" ? "is-active" : ""} onClick={() => setTab("fields")}>Fields</button>
                  </div>
                  {collectionPage(doc, c.id) ? (
                    <button type="button" className="bs-btn" title="The page every item gets" onClick={() => { setPage(collectionPage(doc, c.id)!.id); close(); }}>📄 Open the item page</button>
                  ) : (
                    <button type="button" className="bs-btn is-primary" title="Each item gets its own page, and cards get a Read more link" onClick={() => makeItemPages(c.id)}>📄 Give each item its own page</button>
                  )}
                  <button type="button" className="bs-btn is-danger" onClick={() => showDialog({
                    message: `Delete the collection “${c.name}” and its ${c.items.length} items? Lists showing it will be empty (undo with ⌘Z).`, okLabel: "Delete", danger: true,
                    onOk: () => commit((d) => ({ ...d, collections: (d.collections ?? []).filter((x) => x.id !== c.id) })),
                  })}>Delete</button>
                </div>
                {tab === "items" ? (
                  <div className="bs-items">
                    {lang && <p className="bs-hint" style={{ margin: 0 }}>🌐 Editing {languageName(lang)}: typing here translates the words. Photos, links and numbers are the same in every language.</p>}
                    {shownItems.map((it, i) => <ItemRow key={it.id} c={c} item={it} index={i} onSet={setItem} onMove={move}
                      onRemove={() => change((x) => ({ ...x, items: x.items.filter((y) => y.id !== it.id) }))} />)}
                    {c.items.length < 500 && (
                      <button type="button" className="bs-btn" onClick={() => change((x) => ({ ...x, items: [...x.items, { id: createId("item"), values: {} }] }))}>＋ Add item</button>
                    )}
                  </div>
                ) : (
                  <FieldsEditor c={c} onChange={change} />
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );

}

function ItemRow({ c, item, index, onSet, onMove, onRemove }: {
  c: Collection; item: CollectionItem; index: number; onSet: (id: string, k: string, v: string) => void; onMove: (i: number, d: -1 | 1) => void; onRemove: () => void;
}) {
  const v = (k: string) => item.values[k] ?? "";
  return (
    <div className="bs-item-row">
      <span className="bs-item-num">{index + 1}</span>
      <div className="bs-item-fields">
        {c.fields.map((f) => (
          <label key={f.key} className={`bs-field bs-item-${f.type}`}>
            <span className="bs-field-label">{f.label}</span>
            {f.type === "longtext" ? (
              <textarea className="bs-input" rows={2} value={v(f.key)} maxLength={5000} onChange={(e) => onSet(item.id, f.key, e.target.value)} />
            ) : f.type === "image" ? (
              <span className="bs-item-image">
                {v(f.key) && <img src={v(f.key)} alt="" />}
                <ImageUpload src={v(f.key)} onChange={(src) => onSet(item.id, f.key, src)} />
                <input className="bs-input" placeholder="or a photo's address" value={v(f.key)} onChange={(e) => onSet(item.id, f.key, e.target.value)} />
              </span>
            ) : (
              <input className="bs-input" type={f.type === "number" ? "number" : "text"} value={v(f.key)} maxLength={5000}
                placeholder={f.type === "link" ? "https://… or #/page" : undefined} onChange={(e) => onSet(item.id, f.key, e.target.value)} />
            )}
          </label>
        ))}
      </div>
      <div className="bs-actions">
        <button type="button" title="Move up" disabled={index === 0} onClick={() => onMove(index, -1)}>↑</button>
        <button type="button" title="Move down" onClick={() => onMove(index, 1)}>↓</button>
        <button type="button" title="Remove" className="is-danger" onClick={onRemove}>✕</button>
      </div>
    </div>
  );
}

function FieldsEditor({ c, onChange }: { c: Collection; onChange: (fn: (x: Collection) => Collection, key?: string) => void }) {
  return (
    <div className="bs-items">
      <p className="bs-hint" style={{ marginTop: 0 }}>The information each item has. In a list's card, choose which field each heading, text, photo or button shows.</p>
      {c.fields.map((f, i) => (
        <div key={f.key} className="bs-row" style={{ gap: 8, alignItems: "flex-end" }}>
          <label className="bs-field" style={{ flex: 1 }}>
            <span className="bs-field-label">Field name</span>
            <input className="bs-input" value={f.label} maxLength={60} onChange={(e) => onChange((x) => ({ ...x, fields: x.fields.map((y, k) => (k === i ? { ...y, label: e.target.value } : y)) }), `field:${c.id}:${f.key}`)} />
          </label>
          <label className="bs-field">
            <span className="bs-field-label">Type</span>
            <select className="bs-input" value={f.type} onChange={(e) => onChange((x) => ({ ...x, fields: x.fields.map((y, k) => (k === i ? { ...y, type: e.target.value as CollectionField["type"] } : y)) }))}>
              {FIELD_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
            </select>
          </label>
          <button type="button" className="bs-btn is-danger" disabled={c.fields.length <= 1} title="Remove this field (and its values)"
            onClick={() => onChange((x) => ({ ...x, fields: x.fields.filter((_, k) => k !== i), items: x.items.map((it) => { const { [f.key]: _gone, ...values } = it.values; return { ...it, values }; }) }))}>✕</button>
        </div>
      ))}
      {c.fields.length < 20 && (
        <button type="button" className="bs-btn" onClick={() => onChange((x) => ({ ...x, fields: [...x.fields, { key: fieldKey("New field", x.fields.map((y) => y.key)), label: "New field", type: "text" }] }))}>＋ Add field</button>
      )}
    </div>
  );
}
