import { pageOrComponent, type DesignNode, type PageLike, describeSchedule, hasSchedule } from "@kiki-studio/schema";
import { useEditor, useHost } from "../context";
import { nodeLabel } from "./Palette";

function describe(node: DesignNode): string {
  switch (node.type) {
    case "heading":
    case "text":
      return node.props.text;
    case "button":
      return node.props.label;
    case "image":
      return node.props.alt;
    case "container":
      return node.props.popup ? `Pop-up: ${node.props.popup.name}` : node.props.anchor ? `#${node.props.anchor}` : `${node.children.length} item${node.children.length === 1 ? "" : "s"}`;
    case "plugin":
      return String(node.props.settings.title ?? "");
    case "menu":
      return node.props.brand || `${node.props.items.length} links`;
    case "steps":
      return node.props.items.map((it) => it.title).filter(Boolean).join(" → ");
    case "share":
      return node.props.label || "Share";
    case "toc":
      return node.props.title || "Contents";
    case "icon":
      return node.props.label || node.props.name;
    case "plans":
      return node.props.plans.map((pl) => [pl.name, pl.price].filter(Boolean).join(" ")).filter(Boolean).join(" · ");
    case "logos":
      return node.props.logos.map((l) => l.alt.replace(/ \(logo\)$/, "")).filter(Boolean).join(", ") || `${node.props.logos.length} logos`;
    case "quote":
      return `${node.props.name}: ${node.props.quote}`;
    case "gallery":
      return `${node.props.photos.length} photo${node.props.photos.length === 1 ? "" : "s"}`;
    case "ticker":
      return node.props.items.filter((i) => i.trim()).join(" ✦ ");
    case "list":
      return node.props.items.filter((i) => i.trim()).join(" · ");
    case "stat":
      return `${node.props.prefix ?? ""}${node.props.value}${node.props.suffix ?? ""} ${node.props.label}`;
    case "progress":
      return `${node.props.label} ${node.props.value}%`;
    case "compare":
      return [node.props.beforeLabel, node.props.afterLabel].filter(Boolean).join(" / ") || node.props.afterAlt;
    case "table":
      return node.props.caption || `${node.props.rows.length} rows`;
    case "search":
      return node.props.placeholder;
    case "spacer":
      return `${node.props.height}px`;
    case "divider":
      return node.props.lineStyle;
    case "video":
      return node.props.title;
    case "map":
      return (node.props.places?.length ?? 0) >= 2 ? node.props.places!.map((pl) => pl.name || pl.address).filter(Boolean).join(" · ") : node.props.address;
    case "social":
      return node.props.links.map((l) => l.network).join(", ");
    case "form":
      return node.props.title;
    case "faq":
      return `${node.props.items.length} questions`;
    case "slideshow":
      return `${node.props.slides.length} slides`;
    case "countdown":
      return node.props.label;
    case "component":
      return Object.keys(node.props.overrides ?? {}).length ? "own words" : "copy";
    case "embed":
      return node.props.title;
    case "collection":
      return "list";
  }
}

/** Tree view of the current page, like Lightroom's or Figma's layer list. */
export function Layers() {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const page: PageLike = pageOrComponent(doc, pageId) ?? doc.pages[0]!;
  return (
    <ul className="bs-layers">
      <LayerItem id={page.rootId} depth={0} top={page.component ? "Component" : "Page"} />
    </ul>
  );
}

function LayerItem({ id, depth, top = "Page" }: { id: string; depth: number; top?: string }) {
  const node = useEditor((s) => s.doc.nodes[id]);
  const doc = useEditor((s) => s.doc);
  const selected = useEditor((s) => s.selectedId === id || (!!s.selectedId && s.multi.length > 1 && s.multi.includes(s.selectedId) && s.multi.includes(id)));
  const select = useEditor((s) => s.select);
  const toggleSelect = useEditor((s) => s.toggleSelect);
  const { plugins } = useHost();
  if (!node) return null;

  return (
    <li>
      <button
        type="button"
        className={`bs-layer${selected ? " is-selected" : ""}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={(e) => (e.shiftKey || e.metaKey || e.ctrlKey) && depth > 0 ? toggleSelect(id) : select(id)}
      >
        <span className="bs-layer-type">{depth === 0 ? top : nodeLabel(node, plugins, doc)}</span>
        <span className="bs-layer-desc">{describe(node)}</span>
        {hasSchedule(node.style.show) && <span className="bs-layer-badge" title={`Scheduled: ${describeSchedule(node.style.show)}`}>🕒</span>}
      </button>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((child) => (
            <LayerItem key={child} id={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}
