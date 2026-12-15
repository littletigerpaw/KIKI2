import { sectionAnchors, splitHref, suggestAnchor, type ContainerNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { CheckField, TextField } from "./fields";

const WEB = "__web";

/**
 * Where a link goes: one of the site's pages (and, if you like, a section on it, which the page scrolls to) or any
 * web address. Pages are stored as "#/path", sections as "#/path#section".
 */
export function LinkField({ label = "Goes to", value, onChange }: { label?: string; value: string; onChange: (href: string) => void }) {
  const doc = useEditor((s) => s.doc);
  const isPage = value.startsWith("#/");
  const { path, anchor } = splitHref(isPage ? value : "#/");
  const page = isPage ? doc.pages.find((p) => p.path === path) : undefined;
  const sections = page ? sectionAnchors(doc, page.id) : [];
  const choice = page ? page.id : WEB;
  return (
    <div className="bs-linkfield">
      <label className="bs-field">
        <span className="bs-field-label">{label}</span>
        <select className="bs-input" value={choice}
          onChange={(e) => {
            const pg = doc.pages.find((p) => p.id === e.target.value);
            onChange(pg ? `#${pg.path}` : isPage ? "https://" : value);
          }}>
          {doc.pages.map((p) => <option key={p.id} value={p.id}>📄 {p.name} ({p.path})</option>)}
          <option value={WEB}>🌐 A web address, email or phone…</option>
        </select>
      </label>
      {page && (
        <label className="bs-field">
          <span className="bs-field-label">Section</span>
          <select className="bs-input" value={anchor ?? ""} onChange={(e) => onChange(`#${page.path}${e.target.value ? `#${e.target.value}` : ""}`)}>
            <option value="">Top of the page</option>
            {sections.map((s) => <option key={s.anchor} value={s.anchor}>↳ {s.label} (#{s.anchor})</option>)}
            {anchor && !sections.some((s) => s.anchor === anchor) && <option value={anchor}>⚠ #{anchor} (not found)</option>}
          </select>
          {sections.length === 0 && <span className="bs-hint" style={{ margin: 0 }}>To jump to a section, select it and give it a name for links.</span>}
        </label>
      )}
      {!page && (
        <TextField label="Address (https://…, mailto: or tel:)" value={value} onChange={onChange} />
      )}
    </div>
  );
}

/** A section's name for links, so buttons and menus can jump straight to it. */
export function AnchorField({ node }: { node: ContainerNode }) {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const setProps = useEditor((s) => s.setProps);
  const anchor = node.props.anchor;
  const clean = (v: string) => v.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+/, "").slice(0, 40);
  return (
    <>
      <CheckField label="Buttons and menus can jump to this section" checked={!!anchor}
        onChange={(on) => setProps(node.id, { anchor: on ? suggestAnchor(doc, pageId, node.id) : undefined })} />
      {anchor && (
        <>
          <TextField label="Section name for links" value={anchor} onChange={(v) => setProps(node.id, { anchor: clean(v) || undefined })} />
          <p className="bs-hint" style={{ marginTop: 0 }}>Choose it under “Section” when you set a button or menu link. Its address: <code>#{anchor}</code></p>
        </>
      )}
    </>
  );
}
