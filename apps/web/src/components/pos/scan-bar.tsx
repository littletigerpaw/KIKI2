"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api";

export interface ScannedItem { product_id: string; variant_id: string | null; name: string; price_cents: number; stock: number | null }

/**
 * Scanning at the Register:
 * - USB/Bluetooth scanners type the code and press Enter. Anywhere on the screen (unless you're
 *   typing in a box), a fast burst of keys ending in Enter counts as a scan.
 * - Or type a barcode/SKU in the box.
 * - Or use the tablet's camera (works in Safari on iPad too).
 */
export function ScanBar({ businessId, onItem }: { businessId: string; onItem: (item: ScannedItem) => void }) {
  const [code, setCode] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string }>();
  const [camera, setCamera] = useState(false);
  const buffer = useRef<{ text: string; last: number }>({ text: "", last: 0 });

  async function find(raw: string) {
    const c = raw.trim();
    if (!c) return;
    try {
      const item = await api<ScannedItem>(`/businesses/${businessId}/pos/lookup?code=${encodeURIComponent(c)}`);
      onItem(item);
      setNote({ ok: true, text: `Added ${item.name}` });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    }
  }

  // Hardware scanners: keys arrive a few milliseconds apart, then Enter.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const now = performance.now();
      const b = buffer.current;
      if (now - b.last > 80) b.text = "";
      b.last = now;
      if (e.key === "Enter") {
        if (b.text.length >= 3) {
          e.preventDefault();
          find(b.text);
        }
        b.text = "";
      } else if (e.key.length === 1) {
        b.text += e.key;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `find` only uses the business id and the callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, onItem]);

  function submit(e: FormEvent) {
    e.preventDefault();
    find(code);
    setCode("");
  }

  return (
    <div className="space-y-2">
      <form onSubmit={submit} className="flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan or type a barcode / SKU" aria-label="Barcode or SKU"
          className="min-w-0 flex-1 rounded-lg border-0 bg-white px-3 py-2.5 font-mono text-sm shadow-sm ring-1 ring-slate-200 focus:ring-2 focus:ring-indigo-500" />
        <button type="button" onClick={() => setCamera(true)} className="rounded-lg bg-white px-3 text-sm font-medium shadow-sm ring-1 ring-slate-200 hover:bg-slate-50">📷 Camera</button>
      </form>
      {note && <p className={`text-sm ${note.ok ? "text-green-700" : "text-red-600"}`}>{note.text}</p>}
      {camera && <CameraScan onCode={(c) => { setCamera(false); find(c); }} onClose={() => setCamera(false)} />}
    </div>
  );
}

function CameraScan({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let stop: (() => void) | undefined;
    let done = false;
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoDevice(undefined, video.current!, (result) => {
          if (result && !done) {
            done = true;
            controls.stop();
            onCode(result.getText());
          }
        });
        stop = () => controls.stop();
      } catch {
        setError("Couldn't open the camera. Allow camera access for this site, or use a scanner.");
      }
    })();
    return () => stop?.();
  }, [onCode]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-label="Scan with camera">
      <div className="w-full max-w-md rounded-2xl bg-white p-4">
        <p className="mb-2 font-semibold text-slate-900">Point the camera at the barcode</p>
        <video ref={video} className="aspect-[4/3] w-full rounded-lg bg-black object-cover" muted playsInline />
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        <button onClick={onClose} className="mt-3 w-full rounded-lg bg-slate-100 py-2 text-sm font-medium">Close</button>
      </div>
    </div>
  );
}
