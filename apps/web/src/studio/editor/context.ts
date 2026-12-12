import { createContext, useContext } from "react";
import { useStore } from "zustand";
import type { DesignDocument } from "@bstudio/schema";
import type { EditorState, EditorStore } from "./store";

/**
 * Each <BStudioEditor/> gets its OWN store through this context,
 * so a host app can show several editors at once without them sharing state.
 */
export const EditorContext = createContext<EditorStore | null>(null);

/** Features the HOST app provides (the editor itself never talks to a server). */
export interface HostFeatures {
  /** Builds a downloadable desktop app from the design. Resolve when done; throw to show an error. */
  onExportApp?: (doc: DesignDocument) => Promise<void>;
}

export const HostContext = createContext<HostFeatures>({});

export function useHost(): HostFeatures {
  return useContext(HostContext);
}

export function useEditor<T>(selector: (state: EditorState) => T): T {
  const store = useContext(EditorContext);
  if (!store) throw new Error("useEditor must be used inside <BStudioEditor>");
  return useStore(store, selector);
}
