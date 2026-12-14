/**
 * Rebuilding an old website (from what the AI read in screenshots of it): a new design in the old site's colors
 * and a matching font pairing, each page built from Studio's sections, a menu on every page that lists the pages,
 * and a shared footer. Keeps the project's ID, so its history and saved versions stay with it.
 */
import { FONT_PAIRS, createEmptyDocument, restyle, syncMenus, type DesignDocument, type DesignNode } from "@kiki-studio/schema";
import { nav } from "./blocks";
import { specToNodes } from "./builder";
import { buildAiPage, type AiPagePlan } from "./pages";
import { paletteFor, sectionPresets } from "./sections";

export interface RebuildPlan {
  style: { primary: string; background: string; text: string; fonts: string };
  pages: AiPagePlan[];
}

export function buildRebuiltSite(current: DesignDocument, plan: RebuildPlan): DesignDocument {
  let doc = createEmptyDocument(current.name || "My site");
  doc = { ...doc, id: current.id, targets: current.targets, theme: { ...doc.theme, primaryColor: plan.style.primary } };
  const home0 = doc.pages[0]!;
  doc = { ...doc, nodes: { ...doc.nodes, [home0.rootId]: { ...doc.nodes[home0.rootId]!, style: { backgroundColor: plan.style.background, color: plan.style.text, minHeight: 600 } } as DesignNode } };
  const fonts = FONT_PAIRS.find((f) => f.id === plan.style.fonts) ?? FONT_PAIRS[0]!;
  doc = restyle(doc, { fonts });

  const brand = doc.name;
  plan.pages.slice(0, 6).forEach((p, i) => {
    const { page, nodes } = buildAiPage(doc, p);
    // A menu at the top of every page (its links are set from the pages below)
    const menu = specToNodes(nav(paletteFor(doc), brand, [["Home", "#/"]], undefined, { sticky: true }));
    const root = nodes[page.rootId]!;
    const all = { ...nodes, ...menu.nodes, [page.rootId]: { ...root, children: [menu.rootId, ...root.children] } as DesignNode };
    if (i === 0) {
      // The first page is Home: it takes the empty home page's place at "/"
      const oldRoot = doc.pages[0]!.rootId;
      const { [oldRoot]: _gone, ...rest } = doc.nodes;
      doc = { ...doc, nodes: { ...rest, ...all }, pages: [{ ...page, path: "/", name: p.name || "Home" }] };
    } else {
      doc = { ...doc, nodes: { ...doc.nodes, ...all }, pages: [...doc.pages, page] };
    }
  });
  // A footer on Home, shown on every page
  const footer = sectionPresets.find((s) => s.id === "footer");
  if (footer) {
    const f = specToNodes(footer.build(paletteFor(doc), brand));
    const homeRoot = doc.pages[0]!.rootId;
    const root = doc.nodes[homeRoot]!;
    doc = { ...doc, nodes: { ...doc.nodes, ...f.nodes, [homeRoot]: { ...root, children: [...root.children, f.rootId] } as DesignNode } };
  }
  return syncMenus(doc);
}
