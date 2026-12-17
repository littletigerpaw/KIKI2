import { createStore } from "zustand/vanilla";
import type { Peer, StudioComment } from "./context";
import { paletteFor } from "@kiki-studio/templates";
import {
  addPage,
  makeReadable,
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
  copyFragment,
  pasteFragment,
  type DesignNode,
  type Fragment,
  type Page,
  type PluginInit,
  type Style,
  restyle,
  type RestyleOptions,
  pageOrComponent,
  makeComponent,
  placeComponent,
  detachCopy,
  deleteComponent,
  renameComponent,
  isCyclic,
  isComponentNode,
  type Override,
  startExperiment,
  endExperiment,
  avoidReserved,
  addCollection,
  buildCardTemplate,
  findCollection,
  createItemPage,
  createId,
  applyPatch,
  type Patch,
  mainLanguage,
  translateNode,
  textFields,
  withoutWords,
  setTranslations,
  languageName,
  applyMotion,
  type MotionLevel,
  applyTextStyles, copyLook, pasteLook, similarBlocks, type LookCopy,
  canUngroup, copyFragments, duplicateNodes, groupNodes, groupProblem, removeNodes, topmost, ungroupNode } from "@kiki-studio/schema";

const HISTORY_LIMIT = 100;

/** Settings that hold a block's words (in another language they become translations). */
const WORD_KEYS: Partial<Record<DesignNode["type"], string[]>> = {
  heading: ["text"], text: ["text"], button: ["label"], image: ["alt"], menu: ["brand", "items", "cta"], form: ["fields", "button", "success"],
  faq: ["items"], slideshow: ["slides"], countdown: ["label", "done"], progress: ["label"], stat: ["prefix", "suffix", "label"], list: ["items"], ticker: ["items"], gallery: ["photos"], quote: ["quote", "name", "role"], logos: ["logos"], steps: ["items"], table: ["rows", "caption"], compare: ["beforeAlt", "afterAlt", "beforeLabel", "afterLabel"], video: ["title"], plugin: ["settings"], component: ["overrides"],
};

/** The top block of the page (or component original) being edited. */
export const rootOf = (doc: DesignDocument, pageId: string) => (pageOrComponent(doc, pageId) ?? doc.pages[0]!).rootId;
/** A page or component original that still exists, else Home. */
const stillThere = (doc: DesignDocument, pageId: string) => (pageOrComponent(doc, pageId) ? pageId : doc.pages[0]!.id);
const anyCyclic = (doc: DesignDocument) => (doc.components ?? []).some((c) => isCyclic(doc, c.id));

/** What is currently being dragged: a new block from the palette, or an existing node. */
export type DragItem = { kind: "new"; type: NodeType; plugin?: PluginInit } | { kind: "move"; id: string } | null;

export type Device = "desktop" | "tablet" | "mobile";

/** The selected blocks: several (shift-click), or the one selected, or none. */
export function selectedIds(s: Pick<EditorState, "selectedId" | "multi" | "doc">): string[] {
  if (s.selectedId && s.multi.length > 1 && s.multi.includes(s.selectedId)) return s.multi.filter((id) => s.doc.nodes[id]);
  return s.selectedId && s.doc.nodes[s.selectedId] ? [s.selectedId] : [];
}

export interface EditorState {
  doc: DesignDocument;
  pageId: string;
  selectedId: string | null;
  /** Several blocks selected (shift-click): all of them, the selected one included. Ignored once selectedId isn't in it. */
  multi: string[];
  /** Adds a block to the selection, or takes it out (shift-click or ⌘-click). */
  toggleSelect: (id: string) => void;
  /** Puts the selected blocks in a new section, side by side or one under another. Returns a reason it couldn't. */
  groupSelected: (direction: "row" | "column") => string | null;
  /** Takes the selected section apart (its blocks go where it was). */
  ungroupSelected: () => void;
  /** Changes the style of several blocks in one undo step. */
  setStyleMany: (ids: string[], style: Partial<Style>) => void;
  past: DesignDocument[];
  future: DesignDocument[];
  drag: DragItem;
  device: Device;
  preview: boolean;
  templatesOpen: boolean;
  sectionsOpen: boolean;
  checkOpen: boolean;
  setCheckOpen: (open: boolean) => void;
  /** The text block being edited right on the page (double-click, or "Edit text on the page"). */
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  /** Sections saved to reuse (from the host app, or this browser). */
  saved: { id: string; name: string; fragment: Fragment }[];
  setSaved: (saved: { id: string; name: string; fragment: Fragment }[]) => void;
  /** A copied block (and what's inside it), ready to paste, on any page. */
  clipboard: Fragment | null;
  /** More copied blocks (when several were copied), pasted after the first. */
  clipboardMore: Fragment[];
  copySelected: () => void;
  /** A block's look, copied to paste onto other blocks (Copy style). */
  styleClip: LookCopy | null;
  copyStyle: () => void;
  clearStyleClip: () => void;
  /** Pastes the copied look onto the selected block, or every similar block on this page or the whole site. Returns how many changed. */
  pasteStyle: (scope: "one" | "page" | "site") => number;
  paste: () => void;
  /** A question or message shown in the editor's own dialog (browsers in some apps block confirm/alert). */
  dialog: { message: string; okLabel?: string; danger?: boolean; input?: string; onOk?: (value: string) => void } | null;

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
  setSectionsOpen: (open: boolean) => void;
  /** Asks first (onOk runs if they agree); without onOk it's just a message with an OK button. */
  showDialog: (dialog: EditorState["dialog"]) => void;
  /** Adds a ready-made section (already turned into nodes) to the current page, after the selected section. */
  insertSection: (rootId: string, nodes: Record<string, DesignNode>) => void;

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
  /** Adds a page that's already built (e.g. a ready-made page) and opens it. */
  addBuiltPage: (page: Page, nodes: Record<string, DesignNode>) => void;
  pagesOpen: boolean;
  setPagesOpen: (open: boolean) => void;
  /** The Site style panel (colors and fonts for the whole site). */
  styleOpen: boolean;
  setStyleOpen: (open: boolean) => void;
  /** A page described in the ⌘K bar, for the AI to build when the page gallery opens. */
  pageIdea: string;
  setPageIdea: (idea: string) => void;
  /** The language being edited (null = the main language). In another language, typing saves translations. */
  lang: string | null;
  setLang: (lang: string | null) => void;
  languagesOpen: boolean;
  setLanguagesOpen: (open: boolean) => void;
  /** A/B tests: which version the canvas shows, per test; and the tests panel. */
  abView: Record<string, "a" | "b">;
  setAbView: (experimentId: string, v: "a" | "b") => void;
  testsOpen: boolean;
  setTestsOpen: (open: boolean) => void;
  /** Starts an A/B test on the selected block and shows its B version to edit. */
  startTest: (name: string) => void;
  /** Ends a test, keeping A or B on the page. */
  endTest: (experimentId: string, keep: "a" | "b") => void;
  /** Others editing the same design right now, and the live connection's state. */
  peers: Peer[];
  me: Peer | null;
  liveStatus: "off" | "live" | "connecting" | "offline";
  /** Applies someone else's change (not an undo step: undo only takes back your own changes). */
  applyRemote: (patch: Patch) => void;
  /** Addresses the host serves itself (its knownPaths): new pages steer clear of them. */
  reserved: string[];
  /** 🗂 Content (collections): open, and which collection it shows. */
  contentOpen: boolean;
  contentFocus: string | null;
  openContent: (collectionId?: string) => void;
  closeContent: () => void;
  /** A new collection from a preset; returns its ID. */
  createCollection: (presetId: string) => string;
  /** Shows a collection in a list block, with a card design made from its fields (replacing the old design). */
  connectList: (listId: string, collectionId: string) => void;
  /** Gives each item of a collection its own page (and a "Read more" on its cards), then opens that page. */
  makeItemPages: (collectionId: string) => void;
  /** Which item an item page shows in the editor, by page. */
  previewItem: Record<string, string>;
  setPreviewItem: (pageId: string, itemId: string) => void;
  /** The media library; `mediaPick` set = choosing a photo for a field (the library calls it with the address). */
  mediaOpen: boolean;
  mediaPick: ((url: string) => void) | null;
  openMedia: (pick?: (url: string) => void) => void;
  closeMedia: () => void;
  /** Rebuild an old website from screenshots. */
  rebuildOpen: boolean;
  setRebuildOpen: (open: boolean) => void;
  /** Version history and compare. */
  historyOpen: boolean;
  setHistoryOpen: (open: boolean) => void;
  /** 💬 Comments: the drawer, the comments loaded from the host, and the block a new comment is for. */
  /** 🧭 The Studio Guide drawer. */
  guideOpen: boolean;
  setGuideOpen: (open: boolean) => void;
  /** A question for the Guide to answer as it opens (e.g. a BLOCKS search that found nothing). */
  guideAsk: string | null;
  askGuide: (question: string | null) => void;
  /** 🔎 Find and replace across the site. */
  findOpen: boolean;
  setFindOpen: (open: boolean) => void;
  commentsOpen: boolean;
  setCommentsOpen: (open: boolean) => void;
  comments: StudioComment[];
  setComments: (comments: StudioComment[]) => void;
  commentTarget: { pageId: string; nodeId: string | null } | null;
  commentOn: (target: { pageId: string; nodeId: string | null } | null) => void;
  /** The site map (pages as a tree). */
  mapOpen: boolean;
  setMapOpen: (open: boolean) => void;
  /** The ⌘K command bar. */
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  /** Restyles the whole site (new colors and/or fonts) as one undo step. */
  restyleSite: (options: RestyleOptions) => void;
  /** ✨ Every heading and text gets the text style that fits it (one undo step); returns how many changed. */
  tidyTypography: () => number;
  /** Sets how the whole site moves (one undo step). */
  setMotion: (level: MotionLevel) => void;
  removePage: (pageId: string) => void;

  /* Reusable components */
  /** Where to go back to after editing a component's original. */
  returnPageId: string | null;
  /** Opens a component's original on the canvas (changes show on every copy). */
  editComponent: (componentId: string) => void;
  /** Back to the page you were on. */
  finishComponent: () => void;
  /** Turns the selected block into a component (it's replaced by a copy). */
  makeComponentFromSelected: (name: string) => void;
  /** Adds a copy of a component after the selected block (or into the selected section, or at the end of the page). */
  addComponentCopy: (componentId: string) => boolean;
  /** Makes the selected copy ordinary blocks again (no longer linked). */
  detachSelected: () => void;
  deleteComponent: (componentId: string) => void;
  renameComponent: (componentId: string, name: string) => void;
  /** A copy's own words, link or photo for one block of the original (null = the original's again). */
  setOverride: (copyId: string, nodeId: string, patch: Override | null) => void;
}

export type EditorStore = ReturnType<typeof createEditorStore>;

export function createEditorStore(initial: DesignDocument) {
  let lastKey: string | undefined;
  let lastTime = 0;

  return createStore<EditorState>()((set, get) => ({
    doc: initial,
    pageId: initial.pages[0]!.id,
    selectedId: null,
    multi: [],
    toggleSelect: (id) => {
      const st = get();
      if (!st.doc.nodes[id] || isRootNode(st.doc, id)) return;
      const now = selectedIds(st);
      const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
      set({ multi: next.length > 1 ? next : [], selectedId: next[next.length - 1] ?? null });
    },
    groupSelected: (direction) => {
      const ids = selectedIds(get());
      const problem = groupProblem(get().doc, ids);
      if (problem) return problem;
      let gid: string | null = null;
      get().commit((d) => { const r = groupNodes(d, ids, direction); gid = r.groupId; return r.doc; });
      set({ selectedId: gid, multi: [] });
      return null;
    },
    ungroupSelected: () => {
      const { selectedId, doc } = get();
      if (!selectedId || !canUngroup(doc, selectedId)) return;
      let ids: string[] = [];
      get().commit((d) => { const r = ungroupNode(d, selectedId); ids = r.ids; return r.doc; });
      set({ multi: ids.length > 1 ? ids : [], selectedId: ids[ids.length - 1] ?? null });
    },
    setStyleMany: (ids, style) => get().commit((d) => ids.reduce((acc, id) => updateStyle(acc, id, style), d), `style-many:${ids.join()}:${Object.keys(style).join()}`),
    past: [],
    future: [],
    drag: null,
    device: "desktop",
    preview: false,
    templatesOpen: false,
    sectionsOpen: false,
    pagesOpen: false,
    styleOpen: false,
    setStyleOpen: (styleOpen) => set({ styleOpen }),
    commandOpen: false,
    mapOpen: false,
    historyOpen: false,
    guideOpen: false,
    setGuideOpen: (guideOpen) => set(guideOpen ? { guideOpen, commentsOpen: false } : { guideOpen }),
    guideAsk: null,
    askGuide: (q) => set(q ? { guideAsk: q, guideOpen: true, commentsOpen: false } : { guideAsk: null }),
    findOpen: false,
    setFindOpen: (findOpen) => set({ findOpen }),
    commentsOpen: false,
    comments: [],
    commentTarget: null,
    reserved: [],
    peers: [],
    me: null,
    liveStatus: "off",
    applyRemote: (patch) => {
      const { doc, past, future, pageId, selectedId } = get();
      const next = applyPatch(doc, patch);
      set({
        doc: next,
        past: past.map((d) => applyPatch(d, patch)),
        future: future.map((d) => applyPatch(d, patch)),
        pageId: stillThere(next, pageId),
        selectedId: selectedId && next.nodes[selectedId] ? selectedId : null,
      });
    },
    contentOpen: false,
    contentFocus: null,
    openContent: (id) => set({ contentOpen: true, contentFocus: id ?? get().contentFocus ?? get().doc.collections?.[0]?.id ?? null }),
    closeContent: () => set({ contentOpen: false }),
    createCollection: (presetId) => {
      let id = "";
      get().commit((d) => { const r = addCollection(d, presetId); id = r.collection.id; return r.doc; });
      set({ contentFocus: id });
      return id;
    },
    connectList: (listId, collectionId) => {
      const { doc, pageId } = get();
      const list = doc.nodes[listId];
      const c = findCollection(doc, collectionId);
      if (list?.type !== "collection" || !c) return;
      const pal = paletteFor(doc, doc.pages.some((p) => p.id === pageId) ? pageId : undefined);
      const card = buildCardTemplate(c, { surface: pal.surface, text: pal.text, muted: pal.muted, primary: pal.primary, onPrimary: pal.onPrimary });
      get().commit((d) => {
        const nodes = { ...d.nodes, ...card.nodes };
        const old = list.props.templateId;
        if (old && !Object.values(d.nodes).some((n) => n.type === "collection" && n.id !== listId && n.props.templateId === old)) {
          const drop = (id: string) => { nodes[id]?.children.forEach(drop); delete nodes[id]; };
          drop(old);
        }
        nodes[listId] = { ...list, props: { ...list.props, collectionId, templateId: card.rootId } } as DesignNode;
        return { ...d, nodes };
      });
    },
    previewItem: {},
    setPreviewItem: (pageId, itemId) => set({ previewItem: { ...get().previewItem, [pageId]: itemId } }),
    makeItemPages: (collectionId) => {
      const { doc, reserved } = get();
      const c = findCollection(doc, collectionId);
      if (!c) return;
      const pal = paletteFor(doc);
      // Where "← All …" goes back to: the page with this collection's list, else Home
      const listPage = doc.pages.find((p) => {
        const walk = (id: string): boolean => { const n = doc.nodes[id]; return !!n && ((n.type === "collection" && n.props.collectionId === collectionId) || n.children.some(walk)); };
        return walk(p.rootId);
      });
      let pageId = "";
      get().commit((d) => {
        const r = createItemPage(d, collectionId, { bg: pal.bg, text: pal.text, muted: pal.muted, primary: pal.primary, onPrimary: pal.onPrimary, surface: pal.surface }, listPage ? `#${listPage.path}` : "#/");
        if (!r) return d;
        pageId = r.page.id;
        let next = avoidReserved(r.doc, reserved);
        // Cards of this collection get a "Read more" that opens the item's page
        for (const n of Object.values(next.nodes)) {
          if (n.type !== "collection" || n.props.collectionId !== collectionId) continue;
          const card = next.nodes[n.props.templateId];
          const hasLink = (id: string): boolean => { const x = next.nodes[id]; return !!x && (x.bind?.href === "@url" || x.children.some(hasLink)); };
          if (!card || hasLink(card.id)) continue;
          const body = [...card.children].reverse().map((id) => next.nodes[id]).find((x) => x?.type === "container") ?? card;
          const btn = { id: createId("button"), type: "button", props: { label: "Read more", href: "#/", variant: "link" }, style: { color: pal.primary, fontWeight: 600 }, children: [], bind: { href: "@url" } } as DesignNode;
          const hasOtherLink = body.children.map((id) => next.nodes[id]).find((x) => x?.type === "button" && x.bind?.href && x.bind.href !== "@url");
          if (hasOtherLink) { next = { ...next, nodes: { ...next.nodes, [hasOtherLink.id]: { ...hasOtherLink, bind: { ...hasOtherLink.bind, href: "@url" } } as DesignNode } }; continue; }
          next = { ...next, nodes: { ...next.nodes, [btn.id]: btn, [body.id]: { ...body, children: [...body.children, btn.id] } as DesignNode } };
        }
        return next;
      });
      if (pageId) set({ pageId, selectedId: null, contentOpen: false });
    },
    mediaOpen: false,
    mediaPick: null,
    openMedia: (pick) => set({ mediaOpen: true, mediaPick: pick ?? null }),
    closeMedia: () => set({ mediaOpen: false, mediaPick: null }),
    rebuildOpen: false,
    setRebuildOpen: (rebuildOpen) => set({ rebuildOpen, templatesOpen: false }),
    abView: {},
    setAbView: (id, v) => set({ abView: { ...get().abView, [id]: v }, selectedId: null }),
    testsOpen: false,
    setTestsOpen: (testsOpen) => set({ testsOpen }),
    startTest: (name) => {
      const { selectedId } = get();
      if (!selectedId) return;
      let made: { id: string; variantId: string } | null = null;
      get().commit((d) => {
        const r = startExperiment(d, selectedId, name);
        if (r) made = { id: r.experiment.id, variantId: r.experiment.variantId };
        return r?.doc ?? d;
      });
      if (made) {
        const m = made as { id: string; variantId: string };
        set({ abView: { ...get().abView, [m.id]: "b" }, selectedId: m.variantId });
      }
    },
    endTest: (experimentId, keep) => {
      const e = get().doc.experiments?.find((x) => x.id === experimentId);
      get().commit((d) => endExperiment(d, experimentId, keep));
      const { [experimentId]: _gone, ...abView } = get().abView;
      set({ abView, selectedId: e ? (keep === "b" ? e.variantId : e.nodeId) : null });
    },
    setHistoryOpen: (historyOpen) => set({ historyOpen }),
    setCommentsOpen: (commentsOpen) => set(commentsOpen ? { commentsOpen, guideOpen: false } : { commentsOpen, commentTarget: null }),
    setComments: (comments) => set({ comments }),
    commentOn: (commentTarget) => set({ commentTarget, commentsOpen: true, guideOpen: false }),
    lang: null,
    setLang: (lang) => set({ lang: lang && lang !== mainLanguage(get().doc) ? lang : null }),
    languagesOpen: false,
    setLanguagesOpen: (languagesOpen) => set({ languagesOpen }),
    setMapOpen: (mapOpen) => set({ mapOpen }),
    pageIdea: "",
    setPageIdea: (pageIdea) => set({ pageIdea }),
    setCommandOpen: (commandOpen) => set({ commandOpen }),
    restyleSite: (options) => get().commit((d) => restyle(d, options)),
    setMotion: (level) => get().commit((d) => applyMotion(d, level)),
    tidyTypography: () => {
      let changed = 0;
      get().commit((d) => { const r = applyTextStyles(d); changed = r.changed; return r.doc; });
      return changed;
    },
    checkOpen: false,
    setCheckOpen: (checkOpen) => set({ checkOpen }),
    editingId: null,
    setEditingId: (editingId) => set({ editingId }),
    clipboard: null,
    clipboardMore: [],
    saved: [],
    setSaved: (saved) => set({ saved }),
    styleClip: null,
    clearStyleClip: () => set({ styleClip: null }),
    copyStyle: () => {
      const { selectedId, doc } = get();
      const n = selectedId ? doc.nodes[selectedId] : undefined;
      if (!n || isRootNode(doc, n.id)) return;
      set({ styleClip: copyLook(n) });
    },
    pasteStyle: (scope) => {
      const { styleClip, selectedId, doc, pageId } = get();
      if (!styleClip) return 0;
      const ids = scope === "one"
        ? topmost(doc, selectedIds(get())).length > 1 ? topmost(doc, selectedIds(get()))
          : (selectedId && doc.nodes[selectedId] && !isRootNode(doc, selectedId) ? [selectedId] : [])
        : similarBlocks(doc, styleClip, scope === "site" ? "site" : { pageRootId: rootOf(doc, pageId) });
      if (!ids.length) return 0;
      get().commit((d) => pasteLook(d, ids, styleClip));
      return ids.length;
    },
    copySelected: () => {
      const { selectedId, doc } = get();
      const many = topmost(doc, selectedIds(get()));
      if (many.length > 1) {
        const [first, ...more] = copyFragments(doc, many);
        set({ clipboard: first ?? null, clipboardMore: more });
        return;
      }
      if (!selectedId || isRootNode(doc, selectedId)) return;
      set({ clipboard: copyFragment(doc, selectedId), clipboardMore: [] });
    },
    paste: () => {
      const { clipboard, clipboardMore, doc, pageId } = get();
      const many = selectedIds(get());
      const selectedId = many.length > 1 ? many[many.length - 1]! : get().selectedId;
      if (!clipboard) return;
      // Into the selected section, after the selected block, or at the end of the page
      const pageRoot = rootOf(doc, pageId);
      let parentId = pageRoot;
      let index: number | undefined;
      if (selectedId && doc.nodes[selectedId]) {
        if (doc.nodes[selectedId]!.type === "container") parentId = selectedId;
        else {
          parentId = findParentId(doc, selectedId) ?? pageRoot;
          index = doc.nodes[parentId]!.children.indexOf(selectedId) + 1;
        }
      }
      const pasted: string[] = [];
      get().commit((d) => {
        let at = index;
        for (const f of [clipboard, ...clipboardMore]) {
          const r = pasteFragment(d, f, parentId, at);
          if (anyCyclic(r.doc) || !r.newId) continue; // a component can't go inside itself
          d = r.doc;
          pasted.push(r.newId);
          if (at !== undefined) at++;
        }
        return d;
      });
      if (pasted.length) set({ selectedId: pasted[pasted.length - 1]!, multi: pasted.length > 1 ? pasted : [] });
    },
    dialog: null,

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
        pageId: stillThere(previous, pageId),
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
        pageId: stillThere(next, pageId),
      });
    },

    load: (doc) => set({ doc, pageId: doc.pages[0]!.id, selectedId: null, past: [], future: [] }),

    replaceDocument: (doc) => {
      doc = avoidReserved(doc, get().reserved);
      get().commit(() => doc);
      set({ pageId: doc.pages[0]!.id, selectedId: null, preview: false, templatesOpen: false });
    },
    setTemplatesOpen: (templatesOpen) => set({ templatesOpen }),
    setSectionsOpen: (sectionsOpen) => set({ sectionsOpen }),
    setPagesOpen: (pagesOpen) => set({ pagesOpen }),
    showDialog: (dialog) => set({ dialog }),

    insertSection: (rootId, nodes) => {
      const { doc, pageId, selectedId } = get();
      const pageRoot = rootOf(doc, pageId);
      // After the top-level section that holds the selection, else at the end of the page
      let index: number | undefined;
      let id = selectedId;
      while (id && id !== pageRoot) {
        const parent = findParentId(doc, id);
        if (parent === pageRoot) {
          index = doc.nodes[pageRoot]!.children.indexOf(id) + 1;
          break;
        }
        id = parent;
      }
      // Text readable on the page's own background, whatever section it is
      const readable = makeReadable(nodes, rootId, doc.nodes[pageRoot]?.style.backgroundColor);
      const { [rootId]: root, ...rest } = readable;
      if (!root) return;
      get().commit((d) => insertNode({ ...d, nodes: { ...d.nodes, ...rest } }, root, pageRoot, index));
      set({ selectedId: rootId, sectionsOpen: false });
    },

    select: (id) => set({ selectedId: id, multi: [] }),
    setPage: (pageId) => set({ pageId, selectedId: null }),
    setDrag: (drag) => set({ drag }),
    setDevice: (device) => set({ device }),
    setPreview: (preview) => set({ preview, selectedId: null }),

    addNode: (type, parentId, index, plugin) => {
      const { doc, pageId, selectedId } = get();
      // Default target: into the selected section (at its end), else right after the selected block, else the end of the page
      let target = parentId;
      if (!target && selectedId) {
        if (doc.nodes[selectedId]?.type === "container") target = selectedId;
        else {
          const parent = findParentId(doc, selectedId) ?? undefined;
          target = parent;
          if (parent && index === undefined) index = doc.nodes[parent]!.children.indexOf(selectedId) + 1;
        }
      }
      target ??= rootOf(doc, pageId);

      const node = createNode(type, plugin);
      if (node.type === "menu") {
        // Start from this project: its name and its pages
        node.props.brand = doc.name || node.props.brand;
        node.props.items = doc.pages.slice(0, 6).map((p) => ({ label: p.name, href: `#${p.path}` }));
      }
      get().commit((d) => insertNode(d, node, target, index));
      set({ selectedId: node.id });
    },

    moveNode: (id, parentId, index) => get().commit((d) => {
      const next = moveNode(d, id, parentId, index);
      return anyCyclic(next) ? d : next;
    }),

    deleteSelected: () => {
      const many = selectedIds(get());
      if (many.length > 1) {
        get().commit((d) => removeNodes(d, many));
        set({ selectedId: null, multi: [] });
        return;
      }
      const { selectedId, doc } = get();
      if (!selectedId || isRootNode(doc, selectedId)) return;
      get().commit((d) => removeNode(d, selectedId));
      set({ selectedId: null });
    },

    duplicateSelected: () => {
      const many = selectedIds(get());
      if (many.length > 1) {
        let copies: string[] = [];
        get().commit((d) => { const r = duplicateNodes(d, many); copies = r.newIds; return r.doc; });
        set({ multi: copies.length > 1 ? copies : [], selectedId: copies[copies.length - 1] ?? null });
        return;
      }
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

    setProps: (id, props) => {
      const { lang, doc } = get();
      if (!lang) return get().commit((d) => updateProps(d, id, props), `props:${id}:${Object.keys(props).join()}`);
      // Another language: words become translations; other settings change the shared design
      const original = doc.nodes[id];
      if (!original) return;
      const shown = translateNode(original, doc.translations?.[lang]?.nodes?.[id]);
      const wordKeys = new Set(textFields(original).map((f) => f.key.split(".")[0]!).concat(WORD_KEYS[original.type] ?? []));
      const design: Record<string, unknown> = {};
      const words: { nodeId: string; key: string; text: string }[] = [];
      for (const [k, v] of Object.entries(props)) {
        if (!wordKeys.has(k)) { design[k] = v; continue; }
        const next = { ...shown, props: { ...shown.props, [k]: v } } as DesignNode;
        if (withoutWords(next) !== withoutWords(shown)) {
          get().showDialog({ message: `You're editing ${languageName(lang)}, where only words change. Switch to ${languageName(mainLanguage(doc))} (🌐 in the toolbar) to add, remove or move items or change links.` });
          return;
        }
        const before = new Map(textFields(shown).map((f) => [f.key, f.value]));
        for (const f of textFields(next)) if (f.key.split(".")[0] === k && before.get(f.key) !== f.value) words.push({ nodeId: id, key: f.key, text: f.value });
        // A field emptied completely: back to the main language's words
        for (const [key] of before) if (key.split(".")[0] === k && !textFields(next).some((f) => f.key === key)) words.push({ nodeId: id, key, text: "" });
      }
      get().commit((d) => {
        let out = Object.keys(design).length ? updateProps(d, id, design) : d;
        if (words.length) out = setTranslations(out, lang, words);
        return out;
      }, `props:${lang}:${id}:${Object.keys(props).join()}`);
    },
    setStyle: (id, style) => get().commit((d) => updateStyle(d, id, style), `style:${id}:${Object.keys(style).join()}`),

    addBuiltPage: (page, nodes) => {
      get().commit((d) => avoidReserved({ ...d, pages: [...d.pages, page], nodes: { ...d.nodes, ...nodes } }, get().reserved));
      set({ pageId: page.id, selectedId: null, pagesOpen: false });
    },
    addPage: (name) => {
      let pageId = "";
      get().commit((d) => {
        const result = addPage(d, name);
        pageId = result.page.id;
        return avoidReserved(result.doc, get().reserved);
      });
      if (pageId) set({ pageId, selectedId: null });
    },

    returnPageId: null,
    editComponent: (componentId) => {
      const { pageId, doc } = get();
      set({ returnPageId: doc.pages.some((p) => p.id === pageId) ? pageId : get().returnPageId, pageId: componentId, selectedId: null, preview: false });
    },
    finishComponent: () => {
      const { returnPageId, doc } = get();
      set({ pageId: stillThere(doc, returnPageId ?? doc.pages[0]!.id), selectedId: null, returnPageId: null });
    },
    makeComponentFromSelected: (name) => {
      const { selectedId } = get();
      if (!selectedId) return;
      let copyId: string | null = null;
      get().commit((d) => {
        const r = makeComponent(d, selectedId, name);
        copyId = r?.copyId ?? null;
        return r?.doc ?? d;
      });
      if (copyId) set({ selectedId: copyId });
    },
    addComponentCopy: (componentId) => {
      const { doc, pageId, selectedId } = get();
      const pageRoot = rootOf(doc, pageId);
      let parentId = pageRoot;
      let index: number | undefined;
      if (selectedId && doc.nodes[selectedId] && selectedId !== pageRoot) {
        if (doc.nodes[selectedId]!.type === "container") parentId = selectedId;
        else {
          parentId = findParentId(doc, selectedId) ?? pageRoot;
          index = doc.nodes[parentId]!.children.indexOf(selectedId) + 1;
        }
      }
      let copyId: string | null = null;
      get().commit((d) => {
        const r = placeComponent(d, componentId, parentId, index);
        copyId = r.copyId;
        return r.doc;
      });
      if (copyId) set({ selectedId: copyId });
      return !!copyId;
    },
    detachSelected: () => {
      const { selectedId, doc } = get();
      if (!selectedId || !isComponentNode(doc.nodes[selectedId])) return;
      let newId: string | null = null;
      get().commit((d) => {
        const r = detachCopy(d, selectedId);
        newId = r.newId;
        return r.doc;
      });
      if (newId) set({ selectedId: newId });
    },
    deleteComponent: (componentId) => {
      get().commit((d) => deleteComponent(d, componentId));
      if (get().pageId === componentId) get().finishComponent();
    },
    renameComponent: (componentId, name) => get().commit((d) => renameComponent(d, componentId, name), `component-name:${componentId}`),
    setOverride: (copyId, nodeId, patch) => {
      const { lang, doc } = get();
      const asked = patch;
      if (lang && asked) {
        // Another language: a copy's own words become translations (its own links and photos are shared)
        const copy = doc.nodes[copyId];
        const own = isComponentNode(copy) ? copy.props.overrides?.[nodeId] ?? {} : {};
        const words = (["text", "label", "alt"] as const).filter((k) => asked[k] !== undefined);
        if (words.some((k) => own[k] === undefined)) {
          get().showDialog({ message: `In ${languageName(lang)} this copy uses the original's words. Translate them in the original (✎ Edit the original), or give this copy its own words in ${languageName(mainLanguage(doc))} first.` });
          return;
        }
        if (words.length) get().commit((d) => setTranslations(d, lang, words.map((k) => ({ nodeId: copyId, key: `overrides.${nodeId}.${k}`, text: asked[k]! }))), `override:${lang}:${copyId}:${nodeId}`);
        const rest = Object.fromEntries(Object.entries(asked).filter(([k]) => !(words as string[]).includes(k)));
        if (!Object.keys(rest).length) return;
        patch = rest;
      }
      get().commit((d) => {
        const copy = d.nodes[copyId];
        if (!isComponentNode(copy)) return d;
        const overrides = { ...(copy.props.overrides ?? {}) };
        const merged = patch === null ? undefined : { ...overrides[nodeId], ...patch };
        if (merged) for (const k of Object.keys(merged) as (keyof Override)[]) if (merged[k] === undefined) delete merged[k];
        if (!merged || !Object.keys(merged).length) delete overrides[nodeId];
        else overrides[nodeId] = merged;
        return updateProps(d, copyId, { overrides: Object.keys(overrides).length ? overrides : undefined });
      }, `override:${copyId}:${nodeId}:${patch ? Object.keys(patch).join() : "reset"}`);
    },

    removePage: (pageId) => {
      get().commit((d) => removePage(d, pageId));
      const { doc } = get();
      if (!doc.pages.some((p) => p.id === get().pageId)) set({ pageId: doc.pages[0]!.id, selectedId: null });
    },
  }));
}
