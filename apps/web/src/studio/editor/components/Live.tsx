import { useEffect } from "react";
import { applyPatch, makePatch, pageOrComponent, type DesignDocument } from "@kiki-studio/schema";
import { useEditor, type LiveHost } from "../context";
import type { EditorStore } from "../store";

const SEND_EVERY_MS = 120;

/**
 * Connects the editor to the others editing this design: sends your changes (batched) and where you are,
 * applies theirs as they arrive, and keeps the list of people. Changes made while offline are sent on reconnect.
 */
export function useLive(store: EditorStore, live: LiveHost | undefined) {
  useEffect(() => {
    if (!live) return;
    let synced: DesignDocument = store.getState().doc; // what the others have of ours
    let applying = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      const now = store.getState().doc;
      const patch = makePatch(synced, now);
      if (!patch) return;
      if (conn.sendPatch(patch)) synced = now;
    };
    const conn = live.connect({
      welcome: (you, people) => { store.setState({ me: you, peers: people }); flush(); },
      joined: (p) => store.setState({ peers: [...store.getState().peers.filter((x) => x.id !== p.id), p] }),
      where: (p) => store.setState({ peers: store.getState().peers.map((x) => (x.id === p.id ? p : x)) }),
      left: (id) => store.setState({ peers: store.getState().peers.filter((x) => x.id !== id) }),
      patch: (patch) => {
        synced = applyPatch(synced, patch);
        applying = true;
        try { store.getState().applyRemote(patch); } finally { applying = false; }
      },
      status: (liveStatus) => store.setState({ liveStatus, ...(liveStatus === "live" ? {} : { peers: [] }) }),
    });
    const unsub = store.subscribe((s, prev) => {
      if (s.doc !== prev.doc && !applying && !timer) timer = setTimeout(flush, SEND_EVERY_MS);
      if (s.pageId !== prev.pageId || s.selectedId !== prev.selectedId) conn.sendWhere({ pageId: s.pageId, selectedId: s.selectedId });
    });
    return () => {
      unsub();
      if (timer) { clearTimeout(timer); flush(); }
      conn.close();
      store.setState({ peers: [], me: null, liveStatus: "off" });
    };
  }, [store, live]);
}

const initials = (name: string) => name.replace(/[^a-zA-Z0-9]+/g, " ").trim().split(" ").slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

/** Toolbar: who else is editing (click someone to go to their page), and the connection state. */
export function LivePeople() {
  const peers = useEditor((s) => s.peers);
  const status = useEditor((s) => s.liveStatus);
  const doc = useEditor((s) => s.doc);
  const setPage = useEditor((s) => s.setPage);
  const select = useEditor((s) => s.select);
  if (status === "off") return null;
  return (
    <div className="bs-people" aria-label="Editing now">
      {status !== "live" && <span className="bs-live-status" title="Changes are saved; others will see them when the connection is back">{status === "connecting" ? "Connecting…" : "Offline"}</span>}
      {peers.map((p) => {
        const where = p.pageId ? pageOrComponent(doc, p.pageId)?.name : undefined;
        return (
          <button key={p.id} type="button" className="bs-person" style={{ background: p.color }} title={`${p.name}${where ? ` · on ${where}` : ""}`}
            onClick={() => { if (p.pageId && pageOrComponent(doc, p.pageId)) { setPage(p.pageId); if (p.selectedId) select(p.selectedId); } }}>
            {initials(p.name)}
          </button>
        );
      })}
    </div>
  );
}

/** Canvas: outlines (in their color, as on their avatar) around the blocks others have selected on this page. */
export function PeerSelections() {
  const peers = useEditor((s) => s.peers);
  const pageId = useEditor((s) => s.pageId);
  const css = peers
    .filter((p) => p.pageId === pageId && p.selectedId)
    .map((p) => {
      const sel = `[data-node-id="${p.selectedId!.replace(/[^a-zA-Z0-9_-]/g, "")}"]`;
      return `${sel}{outline:2px dashed ${p.color}!important;outline-offset:2px}`;
    })
    .join("");
  return css ? <style>{css}</style> : null;
}
