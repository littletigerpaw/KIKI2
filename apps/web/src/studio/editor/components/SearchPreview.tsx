import type { DesignDocument, Page } from "@kiki-studio/schema";
import { useHost } from "../context";

/** The words and picture search engines and link previews will most likely use for a page (its own, else fallbacks). */
export function searchLook(doc: DesignDocument, page: Page) {
  const texts: string[] = [];
  let image: string | undefined;
  const walk = (id: string) => {
    const n = doc.nodes[id];
    if (!n) return;
    if (n.type === "text" && n.props.text.trim()) texts.push(n.props.text.trim());
    if (n.type === "image" && !image && n.props.src) image = n.props.src;
    n.children.forEach(walk);
  };
  walk(page.rootId);
  const home = page.id === doc.pages[0]?.id;
  return {
    title: page.seo?.title || (home ? doc.name : `${page.name} · ${doc.name}`),
    description: page.seo?.description || texts.find((t) => t.length > 40) || texts[0] || "",
    image: page.seo?.image || image,
  };
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** How the page will look as a Google result and as a shared link. */
export function SearchPreview({ doc, page }: { doc: DesignDocument; page: Page }) {
  const { siteAddress } = useHost();
  const look = searchLook(doc, page);
  const host = (siteAddress ?? "yoursite.com").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const crumbs = [host, ...page.path.split("/").filter(Boolean)].join(" › ");
  return (
    <div className="bs-serp-wrap">
      <span className="bs-field-label">On Google</span>
      <div className="bs-serp" aria-label="Google result preview">
        <div className="bs-serp-site"><span className="bs-serp-icon" aria-hidden>{doc.name.slice(0, 1).toUpperCase()}</span><span><strong>{doc.name}</strong><em>{crumbs}</em></span></div>
        <div className="bs-serp-title">{cut(look.title, 62)}</div>
        <div className="bs-serp-desc">{look.description ? cut(look.description, 158) : <i>Add a description so people know what they'll find.</i>}</div>
      </div>
      {page.seo?.noindex && <p className="bs-hint" style={{ margin: 0 }}>Hidden from search engines, so this page won't appear on Google.</p>}
      <span className="bs-field-label">When shared (messages, social media)</span>
      <div className="bs-share" aria-label="Link preview">
        {look.image ? <img src={look.image} alt="" /> : <div className="bs-share-none">No picture yet</div>}
        <div className="bs-share-text"><em>{host.toUpperCase()}</em><strong>{cut(look.title, 70)}</strong><span>{cut(look.description, 110)}</span></div>
      </div>
    </div>
  );
}
