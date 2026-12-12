"use client";

import { useEffect } from "react";

/** Inside a block preview frame: tells KIKI Studio how tall the block is, so the frame fits it. */
export function ReportHeight({ id }: { id: string }) {
  useEffect(() => {
    const send = () => window.parent.postMessage({ type: "kiki-block-height", id, height: document.body.scrollHeight }, window.location.origin);
    const watch = new ResizeObserver(send);
    watch.observe(document.body);
    send();
    return () => watch.disconnect();
  }, [id]);
  return null;
}
