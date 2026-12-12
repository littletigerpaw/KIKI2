import { createStore } from "zustand/vanilla";
import {
  addPage,
  createNode,
  duplicateNode,
  findParentId,
  insertNode,
  isRootNode,
  moveNode,
  removeNode,
  removePage,
  updateProps,
  updateStyle,
  type DesignDocument,
  type NodeType,
  type PluginInit,
  type Style,
} from "@kiki-studio/schema";

const HISTORY_LIMIT = 100;

/** What is currently being dragged: a new block from the palette, or an existing node. */
export type DragItem = { kind: "new"; type: NodeType; plugin?: PluginInit } | { kind: "move"; id: string } | null;

export type Device = "desktop" | "tablet" | "mobile";

export interface EditorState {
  doc: DesignDocument;
  pageId: string;
  selectedId: string | null;
  past: DesignDocument[];
  future: DesignDocument[];
  drag: DragItem;
  device: Device;
  preview: boolean;
  templatesOpen: boolean;

  /**
   * Applies a change to the document and records it for undo.
   * Changes sharing a `mergeKey` within one second become ONE undo step
   * (so typing a word in a text field isn't 10 separate undos).
   */
  commit: (change: (doc: DesignDocument) => DesignDocument, mergeKey?: string) => void;
  undo: () => void;
  redo: () => void;
  load: (doc: DesignDocument) => void;
  /** Swaps in a whole new design (e.g. a template) as an undoable step. */
  replaceDocument: (doc: DesignDocument) => void;
  setTemplatesOpen: (open: boolean) => void;

  select: (id: string | null) => void;
  setPage: (pageId: string) => void;
  setDrag: (drag: DragItem) => void;
  setDevice: (device: Device) => void;
  setPreview: (preview: boolean) => void;

  addNode: (type: NodeType, parentId?: string, index?: number, plugin?: PluginInit) => void;
  moveNode: (id: string, parentId: string, index: number) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  nudgeSelected: (direction: -1 | 1) => void;
  setProps: (id: string, props: Record<string, unknown>) => void;
  setStyle: (id: string, style: Partial<Style>) => void;
  addPage: (name: string) => void;
  removePage: (pageId: string) => void;
}

export type EditorStore = ReturnType<typeof createEditorStore>;

export function createEditorStore(initial: DesignDocument) {
  let lastKey: string | undefined;
  let lastTime = 0;

  return createStore<EditorState>()((set, get) => ({
    doc: initial,
    pageId: initial.pages[0]!.id,
    selectedId: null,
    past: [],
    future: [],
    drag: null,
    device: "desktop",
    preview: false,
    templatesOpen: false,

    commit: (change, mergeKey) => {
      const { doc, past } = get();
      const next = change(doc);
      if (next === doc) return; // nothing changed, don't record history
      const now = Date.now();
      const merge = mergeKey !== undefined && mergeKey === lastKey && now - lastTime < 1000;
      lastKey = mergeKey;
      lastTime = now;
      set({ doc: next, past: merge ? past : [...past, doc].slice(-HISTORY_LIMIT), future: [] });
    },

    undo: () => {
      const { past, doc, future, pageId } = get();
      const previous = past.at(-1);
      if (!previous) return;
      set({
        doc: previous,
        past: past.slice(0, -1),
        future: [doc, ...future],
        selectedId: null,
        pageId: previous.pages.some((p) => p.id === pageId) ? pageId : previous.pages[0]!.id,
      });
    },

    redo: () => {
      const { past, doc, future, pageId } = get();
      const next = future[0];
      if (!next) return;
      set({
        doc: next,
        past: [...past, doc],
        future: future.slice(1),
        selectedId: null,
        pageId: next.pages.some((p) => p.id === pageId) ? pageId : next.pages[0]!.id,
      });
    },

    load: (doc) => set({ doc, pageId: doc.pages[0]!.id, selectedId: null, past: [], future: [] }),

    replaceDocument: (doc) => {
      get().commit(() => doc);
      set({ pageId: doc.pages[0]!.id, selectedId: null, preview: false, templatesOpen: false });
    },
    setTemplatesOpen: (templatesOpen) => set({ templatesOpen }),

    select: (id) => set({ selectedId: id }),
    setPage: (pageId) => set({ pageId, selectedId: null }),
    setDrag: (drag) => set({ drag }),
    setDevice: (device) => set({ device }),
    setPreview: (preview) => set({ preview, selectedId: null }),

    addNode: (type, parentId, index, plugin) => {
      const { doc, pageId, selectedId } = get();
      // Default target: the selected container, else the selected node's parent, else the page root
      let target = parentId;
      if (!target && selectedId) {
        target = doc.nodes[selectedId]?.type === "container" ? selectedId : (findParentId(doc, selectedId) ?? undefined);
      }
      target ??= doc.pages.find((p) => p.id === pageId)!.rootId;

      const node = createNode(type, plugin);
      get().commit((d) => insertNode(d, node, target, index));
      set({ selectedId: node.id });
    },

    moveNode: (id, parentId, index) => get().commit((d) => moveNode(d, id, parentId, index)),

    deleteSelected: () => {
      const { selectedId, doc } = get();
      if (!selectedId || isRootNode(doc, selectedId)) return;
      get().commit((d) => removeNode(d, selectedId));
      set({ selectedId: null });
    },

    duplicateSelected: () => {
      const { selectedId, doc } = get();
      if (!selectedId || isRootNode(doc, selectedId)) return;
      let newId: string | null = null;
      get().commit((d) => {
        const result = duplicateNode(d, selectedId);
        newId = result.newId;
        return result.doc;
      });
      if (newId) set({ selectedId: newId });
    },

    nudgeSelected: (direction) => {
      const { selectedId, doc } = get();
      if (!selectedId) return;
      const parentId = findParentId(doc, selectedId);
      if (!parentId) return;
      const index = doc.nodes[parentId]!.children.indexOf(selectedId);
      const target = direction === -1 ? index - 1 : index + 2; // +2 because moveNode adjusts for removal
      if (target < 0 || target > doc.nodes[parentId]!.children.length) return;
      get().commit((d) => moveNode(d, selectedId, parentId, target));
    },

    setProps: (id, props) => get().commit((d) => updateProps(d, id, props), `props:${id}:${Object.keys(props).join()}`),
    setStyle: (id, style) => get().commit((d) => updateStyle(d, id, style), `style:${id}:${Object.keys(style).join()}`),

    addPage: (name) => {
      let pageId = "";
      get().commit((d) => {
        const result = addPage(d, name);
        pageId = result.page.id;
        return result.doc;
      });
      if (pageId) set({ pageId, selectedId: null });
    },

    removePage: (pageId) => {
      get().commit((d) => removePage(d, pageId));
      const { doc } = get();
      if (!doc.pages.some((p) => p.id === get().pageId)) set({ pageId: doc.pages[0]!.id, selectedId: null });
    },
  }));
}
