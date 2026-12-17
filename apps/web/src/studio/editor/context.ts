import { createContext, useContext, useMemo } from "react";
import { translateDoc } from "@kiki-studio/schema";
import { useStore } from "zustand";
import type { ReactNode } from "react";
import type { DesignDocument, Fragment, Patch, PluginNode, PluginSettings, VariantStats } from "@kiki-studio/schema";
import type { AiPagePlan, RebuildPlan } from "@kiki-studio/templates";

/** A section someone saved to reuse. */
export interface SavedSection { id: string; name: string; fragment: Fragment }
import type { EditorState, EditorStore } from "./store";

/**
 * Each <KikiStudioEditor/> gets its OWN store through this context,
 * so a host app can show several editors at once without them sharing state.
 */
export const EditorContext = createContext<EditorStore | null>(null);

/** One setting of a plugin block, shown in the inspector. */
export interface PluginField {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "toggle";
  options?: { value: string; label: string }[]; // for "select"
  min?: number;
  max?: number;
}

/** A block the HOST app adds to the palette (e.g. "Products", drawn from the host's live data). */
export interface PluginDefinition {
  kind: string;
  label: string;
  icon: string;
  description?: string;
  defaults: PluginSettings;
  fields: PluginField[];
  /** Draws the block in the editor (and usually the host's live page). Without it a placeholder shows. */
  render?: (node: PluginNode) => ReactNode;
}

export type AiRewrite = "headline" | "friendlier" | "shorter" | "longer" | "professional" | "fix";
export interface AboutCopy { headline: string; intro: string; story: string[]; values: { title: string; text: string }[] }
/** AI writing the host provides. Each call may throw an Error whose message is shown to the user. */
export interface AiHelp {
  /** Options for new text (best first). */
  rewrite: (task: AiRewrite, text: string, notes?: string) => Promise<string[]>;
  /** A whole About section, from what the owner says about the business. */
  about: (notes: string) => Promise<AboutCopy>;
  /** A page's search title and description, from the words on the page. */
  seo: (pageText: string) => Promise<{ title: string; description: string }>;
  /** A whole page planned from a description ("a page for our summer camp with prices and FAQs"). */
  page?: (description: string, siteText: string) => Promise<AiPagePlan>;
  /** The pages a site should have (besides those it has), each with a description to build it from. */
  sitemap?: (wishes: string, siteText: string) => Promise<{ pages: { name: string; description: string }[] }>;
  /** Reads screenshots of an old website (already uploaded; their addresses) and any words pasted in, and plans its rebuild. */
  rebuild?: (images: string[], text: string) => Promise<RebuildPlan>;
  /** Translates website words into a language (same ids back). */
  translate?: (language: string, items: { id: string; text: string }[]) => Promise<{ id: string; text: string }[]>;
}

/** A photo, music or video file the business uploaded (the media library). */
export interface MediaItem { url: string; name: string; kind: "image" | "audio" | "video"; size: number; uploadedAt: string; used: boolean }
export interface MediaHost {
  /** Everything uploaded, newest first; `used` = something (a page, product, setting…) uses it, anywhere. */
  list: () => Promise<MediaItem[]>;
  /** Deletes a file nothing uses. Throw to show why it can't be deleted. */
  remove?: (item: MediaItem) => Promise<void>;
}

/** A kept version of the design: published, or a checkpoint someone saved. */
export interface VersionInfo { id: string; createdAt: string; kind: "publish" | "checkpoint"; label?: string | null; by?: string | null; live?: boolean }
/** Version history the host keeps (e.g. every publish). */
export interface VersionHost {
  list: () => Promise<VersionInfo[]>;
  load: (id: string) => Promise<DesignDocument>;
  /** Saves the design as it is now under a name. */
  checkpoint?: (label: string, doc: DesignDocument) => Promise<void>;
}

/** A team comment on the design: on a page and (usually) a block; replies have a parentId. */
export interface StudioComment {
  id: string;
  parentId: string | null;
  pageId: string;
  nodeId: string | null;
  body: string;
  author: string;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

/** The host's comments (kept apart from the design). `me` is who's signed in, to tell your comments from others'. */
export interface CommentHost {
  me: string;
  list: () => Promise<StudioComment[]>;
  add: (c: { pageId: string; nodeId: string | null; body: string; parentId?: string }) => Promise<StudioComment>;
  resolve: (id: string, resolved: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/** The Studio Guide (an AI assistant on the host's server): whether it can answer, and a streamed answer. */
export interface GuideHost {
  status: () => Promise<{ available: boolean; reason: string | null; left: number }>;
  /** Streams the answer to the conversation (the last message is the new question), calling onText with each piece. */
  ask: (messages: { role: "user" | "assistant"; content: string }[], context: Record<string, string>, onText: (text: string) => void, signal?: AbortSignal) => Promise<void>;
}

/** The host's store of page passwords: which pages have one, and setting or removing it. */
export interface PageLockHost {
  list: () => Promise<string[]>;
  set: (pageId: string, password: string) => Promise<void>;
  remove: (pageId: string) => Promise<void>;
}

/** Someone else editing the same design. */
export interface Peer { id: string; name: string; email?: string; color: string; pageId?: string; selectedId?: string }
/** A live connection to the others editing this design (the host relays patches and whereabouts). */
export interface LiveConnection {
  /** Returns false when it couldn't be sent (offline): it's sent with the next one. */
  sendPatch: (patch: Patch) => boolean;
  sendWhere: (where: { pageId: string; selectedId: string | null }) => void;
  close: () => void;
}
export interface LiveHost {
  connect: (on: {
    welcome: (you: Peer, people: Peer[]) => void;
    joined: (p: Peer) => void;
    where: (p: Peer) => void;
    left: (id: string) => void;
    patch: (patch: Patch) => void;
    status: (s: "live" | "connecting" | "offline") => void;
  }) => LiveConnection;
}

/** Features the HOST app provides (the editor itself never talks to a server). */
export interface HostFeatures {
  /** Stores an image the user picked and resolves with its web address. Without it, images are added by URL. */
  onUploadImage?: (file: File) => Promise<string>;
  /** AI writing help (e.g. Claude through the host's server). Without it, the ✨ buttons are hidden. */
  ai?: AiHelp;
  /** Writes a description (alt text) of the image at this address, e.g. with AI. Throw to show a message. */
  onDescribeImage?: (src: string) => Promise<string>;
  /** Stores a music file (MP3, M4A…) and resolves with its address. Without it, music is added by link. */
  onUploadAudio?: (file: File) => Promise<string>;
  /** Stores a video file (MP4, WebM) for a section's moving background. Without it, videos are added by link. */
  onUploadVideo?: (file: File) => Promise<string>;
  /** Addresses the host app serves itself (e.g. "/book"), so the checker doesn't call links to them broken. */
  knownPaths?: string[];
  /** The site's web address (e.g. "luna.kiki.com"), for search and link previews. */
  siteAddress?: string;
  /** Sections saved to reuse ("Saved by you" in Add section). Without these, they're kept in this browser. */
  savedSections?: SavedSection[];
  onSaveSection?: (name: string, fragment: Fragment) => Promise<SavedSection>;
  onDeleteSection?: (id: string) => Promise<void>;
  /** Extra blocks from the host app, listed under their own heading in the palette. */
  plugins?: PluginDefinition[];
  /** The palette heading for the host's blocks. */
  pluginsTitle?: string;
  /** A/B test results counted on the live site, by test: views and goals reached for A and B. */
  abStats?: () => Promise<Record<string, { a: VariantStats; b: VariantStats }>>;
  /** The media library: every uploaded photo and music file, to reuse or clear out. */
  media?: MediaHost;
  /** Live editing with others (presence and changes as they happen). */
  live?: LiveHost;
  /** Version history (published versions, checkpoints). Without it, checkpoints are kept in this browser. */
  versions?: VersionHost;
  /** 🧭 The Studio Guide: step-by-step help from AI. Without it, the Guide is hidden. */
  guide?: GuideHost;
  /** Team comments pinned to blocks (💬). Without it, the comments panel is hidden. */
  comments?: CommentHost;
  /** Passwords for password-protected pages (kept by the host, never in the design). Without it, pages can't be protected. */
  pageLocks?: PageLockHost;
  /** Builds a downloadable desktop app from the design. Resolve when done; throw to show an error. */
  onExportApp?: (doc: DesignDocument) => Promise<void>;
}

export const HostContext = createContext<HostFeatures>({});

export function useHost(): HostFeatures {
  return useContext(HostContext);
}

/** The host's definition for a plugin block (undefined if the host doesn't know that kind). */
export function usePlugin(kind: string): PluginDefinition | undefined {
  return useContext(HostContext).plugins?.find((p) => p.kind === kind);
}

/** The editor's store itself, for actions that need several steps. */
export function useEditorStore(): EditorStore {
  const store = useContext(EditorContext);
  if (!store) throw new Error("useEditorStore must be used inside <KikiStudioEditor>");
  return store;
}

export function useEditor<T>(selector: (state: EditorState) => T): T {
  const store = useContext(EditorContext);
  if (!store) throw new Error("useEditor must be used inside <KikiStudioEditor>");
  return useStore(store, selector);
}

/** The design as it shows in the language being edited (the same blocks, translated words). */
export function useViewDoc(): DesignDocument {
  const doc = useEditor((s) => s.doc);
  const lang = useEditor((s) => s.lang);
  return useMemo(() => translateDoc(doc, lang), [doc, lang]);
}
