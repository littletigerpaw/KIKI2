"use client";

import { useEffect, useRef, useState } from "react";
import type { PluginNode } from "@bstudio/schema";
import { blockFor, blockSettings } from "@/lib/kiki-blocks";

/** In KIKI Studio's canvas: a KIKI live block, drawn by the store itself with live data, in a frame that fits it. */
export function BlockPreview({ node, host }: { node: PluginNode; host: string | undefined }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  const block = blockFor(node.props.kind);
  const s = blockSettings(node.props.settings);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === "kiki-block-height" && e.data.id === node.id) setHeight(Number(e.data.height) || 0);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [node.id]);

  if (!block || !host) return <Note>{block ? "Set up your store address first." : "This block isn't available."}</Note>;
  const src = `/studio-block?${new URLSearchParams({ host, kind: block.kind, title: s.title, count: String(s.count ?? ""), link: s.link ? "1" : "0", id: node.id })}`;
  const empty = height !== null && height < 8;
  return (
    <div style={{ position: "relative" }}>
      <iframe ref={frame} src={src} title={`${block.label} preview`} loading="lazy"
        style={{ display: empty ? "none" : "block", width: "100%", height: height ?? 240, border: 0, background: "transparent" }} />
      {empty && <Note>{block.icon} {block.label}: nothing to show yet. Add some in your dashboard and they&apos;ll appear here.</Note>}
      {/* Clicks select the block in the editor instead of going into the preview. */}
      <div style={{ position: "absolute", inset: 0 }} aria-hidden />
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ border: "2px dashed #c7cbd4", borderRadius: 8, padding: 24, textAlign: "center", color: "#6b7280", fontSize: 14, fontFamily: "system-ui" }}>
      {children}
    </div>
  );
}
