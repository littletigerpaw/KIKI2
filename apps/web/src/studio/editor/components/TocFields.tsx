/**
 * The Contents block's settings: its title, which headings it lists, numbers or not, and its look. It finds the
 * page's headings itself, so this also shows what it lists right now.
 */
import { pageHeadings, type DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { CheckField, SelectField, TextField } from "./fields";

type TocNode = Extract<DesignNode, { type: "toc" }>;

export function TocFields({ node }: { node: TocNode }) {
  const setProps = useEditor((s) => s.setProps);
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const page = doc.pages.find((p) => p.id === pageId);
  const p = node.props;
  const set = (patch: Partial<TocNode["props"]>) => setProps(node.id, patch);
  const items = page ? pageHeadings(doc, page.rootId, p.depth === "h2h3") : [];
  return (
    <>
      <TextField label="Title (blank = none)" value={p.title} onChange={(title) => set({ title: title.slice(0, 80) })} />
      <div className="bs-row">
        <SelectField label="Lists" value={p.depth} onChange={(depth) => set({ depth })}
          options={[{ value: "h2", label: "Section headings" }, { value: "h2h3", label: "Section headings and sub-headings" }]} />
        <SelectField label="Look" value={p.look} onChange={(look) => set({ look })}
          options={[{ value: "box", label: "In a box" }, { value: "list", label: "Plain list" }, { value: "row", label: "Side by side (buttons)" }]} />
      </div>
      <CheckField label="Numbered" checked={p.numbered} onChange={(numbered) => set({ numbered })} />
      <p className="bs-hint" style={{ marginTop: 0 }}>
        {items.length
          ? `Lists ${items.length} heading${items.length === 1 ? "" : "s"} on this page: ${items.slice(0, 4).map((i) => `“${i.text}”`).join(", ")}${items.length > 4 ? "…" : ""}. It updates by itself when you change them.`
          : "This page has no Heading 2 yet (the size of section titles). Add some, or change a heading's size, and they'll be listed here."}
      </p>
    </>
  );
}
