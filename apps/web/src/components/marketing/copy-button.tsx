"use client";

import { useState } from "react";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold text-indigo-600 ring-1 ring-slate-300 hover:bg-slate-50"
    >
      {copied ? "Copied ✓" : label}
    </button>
  );
}
