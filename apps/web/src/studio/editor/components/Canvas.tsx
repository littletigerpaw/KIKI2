import { useEffect, useMemo, useRef, useState, type DragEvent, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { DesignRenderer, DISMISS_SCRIPT, dismissKeys, FORM_SCRIPT, GATE_SCRIPT, LIGHTBOX_SCRIPT, hasLightbox, MOTION_SCRIPT, SCHEDULE_SCRIPT, SEARCH_SCRIPT, WIDGETS_SCRIPT, hasGated, hasMotion, hasSearch, hasWidgets, type NodeAttributes } from "@kiki-studio/renderer";
import { cardTemplateOf, matchItemPage, type PageLike, pageOrComponent, findParentId, isDescendant, isRootNode, type DesignDocument, type DesignNode, type PluginNode, describeSchedule, hasSchedule, scheduledNodes } from "@kiki-studio/schema";
import { PluginPlaceholder } from "@kiki-studio/renderer";
import { openThreadsByNode } from "./Comments";
import { useEditor, useHost, useViewDoc } from "../context";
import type { DragItem } from "../store";

interface DropTarget {
  parentId: string;
  index: number;
}

const DEVICE_WIDTH = { desktop: "100%", tablet: "768px", mobile: "390px" } as const;

/**
 * Works out where a drop would land, from the pointer position:
 * - over a section: between the children closest to the pointer
 * - over a block: before or after it, inside its parent
 */
function computeDropTarget(
  doc: DesignDocument,
  node: DesignNode,
  element: HTMLElement,
  e: DragEvent,
  drag: DragItem,
): DropTarget | null {
  let target: DropTarget | null = null;

  if (node.type === "container") {
    const row = node.props.direction === "row";
    const children = Array.from(element.children).filter(
      (c): c is HTMLElement => c instanceof HTMLElement && !!c.dataset.nodeId,
    );
    let index = children.length;
    for (let i = 0; i < children.length; i++) {
      const rect = children[i]!.getBoundingClientRect();
      const pos = row ? e.clientX : e.clientY;
      const mid = row ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
      if (pos < mid) {
        index = i;
        break;
      }
    }
    target = { parentId: node.id, index };
  } else {
    const parentId = findParentId(doc, node.id);
    const parent = parentId ? doc.nodes[parentId] : undefined;
    if (!parentId || !parent || parent.type !== "container") return null;
    const row = parent.props.direction === "row";
    const rect = element.getBoundingClientRect();
    const after = row ? e.clientX > rect.left + rect.width / 2 : e.clientY > rect.top + rect.height / 2;
    target = { parentId, index: parent.children.indexOf(node.id) + (after ? 1 : 0) };
  }

  // A section can't be dropped inside itself
  if (drag?.kind === "move" && isDescendant(doc, drag.id, target.parentId)) return null;
  return target;
}

export function Canvas() {
  const doc = useViewDoc(); // the words in the language being edited
  const lang = useEditor((s) => s.lang);
  const abView = useEditor((s) => s.abView);
  const openContent = useEditor((s) => s.openContent);
  const previewItem = useEditor((s) => s.previewItem);
  const setPreviewItem = useEditor((s) => s.setPreviewItem);
  const pageId = useEditor((s) => s.pageId);
  const selectedId = useEditor((s) => s.selectedId);
  const multi = useEditor((s) => s.multi);
  const toggleSelect = useEditor((s) => s.toggleSelect);
  const drag = useEditor((s) => s.drag);
  const device = useEditor((s) => s.device);
  const preview = useEditor((s) => s.preview);
  const select = useEditor((s) => s.select);
  const setDrag = useEditor((s) => s.setDrag);
  const setPage = useEditor((s) => s.setPage);
  const addNode = useEditor((s) => s.addNode);
  const moveNode = useEditor((s) => s.moveNode);

  const { plugins } = useHost();
  const renderPlugin = (node: PluginNode) => {
    const def = plugins?.find((p) => p.kind === node.props.kind);
    return def?.render ? def.render(node) : <PluginPlaceholder node={node} />;
  };
  const setProps = useEditor((s) => s.setProps);
  const [hoverId, setHoverId] = useState<string | null>(null);
  // Editing text right on the page (double-click a heading, paragraph or button)
  const editingId = useEditor((s) => s.editingId);
  const setEditingId = useEditor((s) => s.setEditingId);
  const cancelled = useRef(false);
  const textOf = (node: DesignNode) =>
    node.type === "heading" || node.type === "text" ? node.props.text : node.type === "button" ? node.props.label : null;

  useEffect(() => {
    if (!editingId) return;
    const el = document.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(editingId)}"]`);
    if (!el) return;
    el.focus();
    const range = document.createRange(); // caret at the end
    range.selectNodeContents(el);
    range.collapse(false);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  }, [editingId]);

  useEffect(() => {
    if (preview) setEditingId(null);
  }, [preview]);

  // Preview draws in the browser, so scripts inside the page don't run by themselves: start the motion
  // (tilting cards, headline effects) and widgets (slideshows, countdowns). Both keep watching the page.
  // Also scheduled blocks (shown only when it's their time), privacy cards' Load buttons and search boxes.
  const needsMotion = hasMotion(doc), needsWidgets = hasWidgets(doc), needsSchedule = scheduledNodes(doc).length > 0;
  const needsGate = hasGated(doc), needsSearch = hasSearch(doc), needsForms = Object.values(doc.nodes).some((n) => n.type === "form");
  const needsLightbox = hasLightbox(doc), needsDismiss = dismissKeys(doc).length > 0;
  useEffect(() => {
    if (!preview) return;
    const timer = setTimeout(() => {
      if (needsMotion) new Function(MOTION_SCRIPT)();
      if (needsWidgets) new Function(WIDGETS_SCRIPT)();
      if (needsSchedule) new Function(SCHEDULE_SCRIPT)();
      if (needsGate) new Function(GATE_SCRIPT)();
      if (needsSearch) new Function(SEARCH_SCRIPT)();
      if (needsLightbox) new Function(LIGHTBOX_SCRIPT)();
      if (needsDismiss) new Function(DISMISS_SCRIPT)();
      if (needsForms) new Function(FORM_SCRIPT)(); // steps and questions that show for some answers (sending needs the host)
    }, 50);
    return () => clearTimeout(timer);
  }, [preview, needsMotion, needsWidgets, needsSchedule, needsGate, needsSearch, needsForms, needsLightbox, needsDismiss]);

  const finishEditing = (node: DesignNode, el: HTMLElement) => {
    const before = textOf(node) ?? "";
    const after = cancelled.current ? before : el.innerText.replace(/\n{3,}/g, "\n\n").trim();
    cancelled.current = false;
    el.textContent = after || before; // put the DOM back in step with what React will render
    setEditingId(null);
    if (after && after !== before) setProps(node.id, node.type === "button" ? { label: after } : { text: after });
  };
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  const page: PageLike = pageOrComponent(doc, pageId) ?? doc.pages[0]!;

  // The selected block in view (one just added, or picked in Layers): only scrolls when it's off screen
  useEffect(() => {
    if (!selectedId || preview) return;
    const el = document.querySelector(`.bs-canvas [data-node-id="${CSS.escape(selectedId)}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId, preview]);

  // A block let go somewhere it can't go (off the page, over a panel) springs back: say why, briefly
  const dropped = useRef(false);
  const [dropHint, setDropHint] = useState<false | "off" | "same">(false);
  useEffect(() => {
    if (!dropHint) return;
    const t = setTimeout(() => setDropHint(false), 6000);
    return () => clearTimeout(t);
  }, [dropHint]);

  const finishDrop = (target: DropTarget | null) => {
    if (target) dropped.current = true;
    // Dropped where it already was (often a drag sideways): blocks go in order, so point to Position
    if (target && drag?.kind === "move") {
      const parentId = findParentId(doc, drag.id);
      const at = parentId ? doc.nodes[parentId]!.children.indexOf(drag.id) : -1;
      if (parentId === target.parentId && (target.index === at || target.index === at + 1)) setDropHint("same");
    }
    if (target && drag?.kind === "new") addNode(drag.type, target.parentId, target.index, drag.plugin);
    if (target && drag?.kind === "move") moveNode(drag.id, target.parentId, target.index);
    setDrag(null);
    setDropTarget(null);
  };

  const sameTarget = (a: DropTarget | null, b: DropTarget | null) =>
    a?.parentId === b?.parentId && a?.index === b?.index;

  const comments = useEditor((s) => s.comments);
  const threads = useMemo(() => openThreadsByNode(comments, pageId), [comments, pageId]);

  // Attributes attached to every rendered block while editing
  const getNodeProps = (node: DesignNode): NodeAttributes => {
    const root = isRootNode(doc, node.id);
    const parentId = findParentId(doc, node.id);
    const parent = parentId ? doc.nodes[parentId] : undefined;
    const siblings = parent?.children ?? [];
    const index = siblings.indexOf(node.id);

    // Show an insertion line on the sibling next to the drop position
    let insert: string | undefined;
    if (dropTarget && dropTarget.parentId === parentId) {
      if (dropTarget.index === index) insert = "before";
      else if (dropTarget.index === siblings.length && index === siblings.length - 1) insert = "after";
    }

    const editing = node.id === editingId;
    const classes = ["bs-node"];
    if (editing) classes.push("is-editing");
    if (node.id === selectedId || (selectedId && multi.length > 1 && multi.includes(selectedId) && multi.includes(node.id))) classes.push("is-selected");
    if (node.id === hoverId && !drag) classes.push("is-hover");
    if (dropTarget?.parentId === node.id) classes.push("is-drop-target");
    const talk = threads.get(node.id);
    if (talk) classes.push("has-comments");
    const scheduled = hasSchedule(node.style.show);
    if (scheduled) classes.push("is-scheduled");

    return {
      className: classes.join(" "),
      "data-node-id": node.id,
      ...(scheduled || talk ? { title: [talk ? `💬 ${talk} open comment${talk === 1 ? "" : "s"}` : "", scheduled ? `🕒 Scheduled: ${describeSchedule(node.style.show!)}` : ""].filter(Boolean).join(" · ") } : {}),
      "data-insert": insert,
      "data-dir": parent?.type === "container" ? parent.props.direction : undefined,
      draggable: !root && !editing,
      ...(editing
        ? {
            contentEditable: "plaintext-only" as const,
            suppressContentEditableWarning: true,
            spellCheck: true,
            onBlur: (e: FocusEvent) => finishEditing(node, e.currentTarget as HTMLElement),
            onKeyDown: (e: KeyboardEvent) => {
              e.stopPropagation();
              if (e.key === "Escape") {
                cancelled.current = true;
                (e.currentTarget as HTMLElement).blur();
              } else if (e.key === "Enter" && !(e.shiftKey && node.type === "text")) {
                e.preventDefault();
                (e.currentTarget as HTMLElement).blur();
              }
            },
          }
        : {}),
      onDoubleClick: (e: MouseEvent) => {
        if (textOf(node) === null) return;
        e.preventDefault();
        e.stopPropagation();
        select(node.id);
        // Words that come from a collection's items are edited in 🗂 Content, not on the card design
        if (node.bind?.text || node.bind?.label) { openContent(cardTemplateOf(doc, node.id)?.props.collectionId); return; }
        setEditingId(node.id);
      },
      onClick: (e: MouseEvent) => {
        e.preventDefault(); // stop buttons/links from navigating while editing
        e.stopPropagation();
        // Shift or ⌘/Ctrl: add it to the selection (or take it out)
        if ((e.shiftKey || e.metaKey || e.ctrlKey) && !root) { toggleSelect(node.id); return; }
        select(node.id);
      },
      onMouseOver: (e: MouseEvent) => {
        e.stopPropagation();
        setHoverId(node.id);
      },
      onDragStart: (e: DragEvent) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", node.id);
        dropped.current = false;
        setDropHint(false);
        setDrag({ kind: "move", id: node.id });
        select(node.id);
      },
      onDragEnd: (e: DragEvent) => {
        // Let go somewhere it can't go (Esc cancels on purpose: no hint then)
        if (!dropped.current && e.dataTransfer?.dropEffect === "none" && (e.clientX !== 0 || e.clientY !== 0)) setDropHint("off");
        setDrag(null);
        setDropTarget(null);
      },
      onDragOver: (e: DragEvent) => {
        if (!drag) return;
        e.preventDefault();
        e.stopPropagation();
        const target = computeDropTarget(doc, node, e.currentTarget as HTMLElement, e, drag);
        e.dataTransfer.dropEffect = target ? (drag.kind === "new" ? "copy" : "move") : "none";
        if (!sameTarget(target, dropTarget)) setDropTarget(target);
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        finishDrop(computeDropTarget(doc, node, e.currentTarget as HTMLElement, e, drag));
      },
    };
  };

  // Dropping on the grey area around the page adds to the end of the page
  const rootNode = doc.nodes[page.rootId];
  const onFrameDragOver = (e: DragEvent) => {
    if (!drag || !rootNode) return;
    e.preventDefault();
    const target = { parentId: rootNode.id, index: rootNode.children.length };
    if (drag.kind === "move" && isDescendant(doc, drag.id, target.parentId)) return;
    if (!sameTarget(target, dropTarget)) setDropTarget(target);
  };

  // In preview mode, links like "#/about" switch to the matching page
  const onPreviewClick = (e: MouseEvent) => {
    const link = (e.target as HTMLElement).closest("a");
    const href = link?.getAttribute("href");
    if (!href?.startsWith("#")) return;
    e.preventDefault();
    // "#/services#prices": that page, then scroll to its Prices section
    const [path, anchor] = href.slice(1).split("#");
    // An item's page ("#/team/sam-lee"): the item page, previewing that item
    const item = matchItemPage(doc, path || "/");
    if (item) { setPreviewItem(item.page.id, item.item.id); setPage(item.page.id); return; }
    const match = doc.pages.find((p) => p.path === (path || "/"));
    if (match && match.id !== page.id) setPage(match.id);
    if (anchor) setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" }), match && match.id !== page.id ? 120 : 0);
  };

  return (
    <div
      className={`bs-canvas${preview ? " is-preview" : ""}`}
      onClick={() => select(null)}
      onMouseLeave={() => setHoverId(null)}
      onDragOver={onFrameDragOver}
      onDrop={(e) => {
        e.preventDefault();
        finishDrop(dropTarget);
      }}
    >
      <div className="bs-frame" style={{ width: DEVICE_WIDTH[device] }}>
        {preview ? (
          <div onClick={onPreviewClick}>
            <DesignRenderer doc={doc} pageId={page.id} renderPlugin={renderPlugin} lang={lang ?? undefined} abView={abView} item={previewItem[page.id]} scripts={false} />
          </div>
        ) : (
          <DesignRenderer
            doc={doc}
            pageId={page.id}
            lang={lang ?? undefined}
            abView={abView}
            item={previewItem[page.id]}
            editing
            getNodeProps={getNodeProps}
            renderPlugin={renderPlugin}
            renderEmpty={(node) => (
              <div className="bs-empty">{isRootNode(doc, node.id) ? "Drag blocks here to start your page" : "Drop blocks here"}</div>
            )}
          />
        )}
      </div>
      {dropHint && (
        <div className="bs-drop-hint" role="status" onClick={(e) => e.stopPropagation()}>
          {dropHint === "same" ? (
            <span>
              Blocks sit in order, so dragging sideways keeps it in the same place. To move it <b>left, center or
              right</b>, use <b>Style → Position</b> on the right. To put it beside another block, ⇧-click both and choose
              <b>⬌ Group side by side</b>.
            </span>
          ) : (
            <span>
              That spot isn't on the page, so the block went back. Let go where the <b>blue line</b> shows: between two
              blocks or inside a section. Or select it and use <b>↑ ↓</b> at the top of its settings, or drag it in Layers.
            </span>
          )}
          <button type="button" aria-label="Close" onClick={() => setDropHint(false)}>✕</button>
        </div>
      )}
    </div>
  );
}
