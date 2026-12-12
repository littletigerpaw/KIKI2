"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { loadBusiness } from "@/lib/store";

// The app icon designer: letters, an emoji or symbol, the logo, or an uploaded picture, on a color or gradient.
// It's drawn here in the browser (so any font or emoji works) and saved as a square picture.

type Kind = "initials" | "symbol" | "logo" | "upload";
type Font = "sans" | "serif" | "rounded" | "mono" | "script";
export interface IconDesign {
  kind: Kind; text: string; symbol: string; font: Font; bold: boolean;
  background: string; background2: string | null; foreground: string; scale: number; image: string | null;
}
interface AppSettings { icon: string | null; name: string; design: IconDesign }

const FONTS: Record<Font, [string, string]> = {
  sans: ["Clean", "system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif"],
  serif: ["Classic", "Georgia, 'Times New Roman', serif"],
  rounded: ["Rounded", "'SF Pro Rounded', 'Arial Rounded MT Bold', 'Varela Round', system-ui, sans-serif"],
  mono: ["Typewriter", "Menlo, Consolas, 'Courier New', monospace"],
  script: ["Script", "'Snell Roundhand', 'Brush Script MT', 'Segoe Script', cursive"],
};
const SYMBOLS = ["✨", "⭐", "♥", "✂️", "💇", "💅", "💆", "🏋️", "🧘", "🍽️", "☕", "🍸", "🎵", "🐾", "🔧", "🚗", "🏡", "✈️", "📸", "🎨", "🎈", "📚", "🖋️", "🛍️", "🌿", "🌸", "🔥", "💎"];
const SIZE = 1024;

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "K";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // so the finished icon can be saved
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't load that picture"));
    img.src = src;
  });
}

/** Draws the icon (square, full bleed: phones round the corners themselves). */
async function draw(canvas: HTMLCanvasElement, d: IconDesign) {
  const ctx = canvas.getContext("2d")!;
  const s = canvas.width;
  ctx.clearRect(0, 0, s, s);
  if (d.background2) {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, d.background);
    g.addColorStop(1, d.background2);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = d.background;
  }
  ctx.fillRect(0, 0, s, s);
  const scale = d.scale / 100;
  if ((d.kind === "logo" || d.kind === "upload") && d.image) {
    const img = await loadImage(d.image);
    if (d.kind === "upload") {
      // Fill the square (cropped to fit), zoomed by the size setting
      const z = Math.max(s / img.width, s / img.height) * Math.max(1, d.scale / 70); // 70% = just fills it
      const w = img.width * z, h = img.height * z;
      ctx.drawImage(img, (s - w) / 2, (s - h) / 2, w, h);
    } else {
      const box = s * scale;
      const z = Math.min(box / img.width, box / img.height);
      const w = img.width * z, h = img.height * z;
      ctx.drawImage(img, (s - w) / 2, (s - h) / 2, w, h);
    }
    return;
  }
  const text = d.kind === "symbol" ? d.symbol || "✨" : (d.text || "K").slice(0, 3);
  const fit = d.kind === "symbol" ? 0.72 : text.length === 1 ? 0.78 : text.length === 2 ? 0.58 : 0.42;
  ctx.font = `${d.bold && d.kind === "initials" ? 700 : 400} ${Math.round(s * scale * fit)}px ${d.kind === "symbol" ? "'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif" : FONTS[d.font][1]}`;
  ctx.fillStyle = d.foreground;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText(text);
  const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  ctx.fillText(text, s / 2, s / 2 + height / 2 - m.actualBoundingBoxDescent);
}

/** Starting points: one tap, then fine-tune. */
function presets(brand: string, name: string, logo: string | null): [string, Partial<IconDesign>][] {
  const ini = initialsOf(name);
  return [
    ["Brand letters", { kind: "initials", text: ini, background: brand, background2: null, foreground: "#ffffff", font: "sans", bold: true, scale: 70 }],
    ["Gradient", { kind: "initials", text: ini, background: brand, background2: "#ec4899", foreground: "#ffffff", font: "rounded", bold: true, scale: 70 }],
    ["Light", { kind: "initials", text: ini, background: "#ffffff", background2: null, foreground: brand, font: "sans", bold: true, scale: 70 }],
    ["Elegant", { kind: "initials", text: ini.slice(0, 1), background: "#111111", background2: null, foreground: "#d4af37", font: "serif", bold: false, scale: 80 }],
    ["Script", { kind: "initials", text: ini.slice(0, 1), background: "#fdf2f8", background2: null, foreground: brand, font: "script", bold: false, scale: 90 }],
    ["Sparkle", { kind: "symbol", symbol: "✨", background: brand, background2: "#111827", foreground: "#ffffff", scale: 70 }],
    ...(logo ? [["Your logo", { kind: "logo", image: logo, background: "#ffffff", background2: null, scale: 72 }] as [string, Partial<IconDesign>]] : []),
  ];
}

export function AppIconDesigner({ businessId, businessName, host }: { businessId: string; businessName: string; host: string | null }) {
  const [saved, setSaved] = useState<AppSettings>();
  const [d, setD] = useState<IconDesign>();
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("#4f46e5");
  const [logo, setLogo] = useState<string | null>(null);
  const [preview, setPreview] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    Promise.all([api<AppSettings>(`/businesses/${businessId}/app`), host ? loadBusiness(host) : Promise.resolve(null)]).then(([s, b]) => {
      const color = b?.primary_color ?? "#4f46e5";
      setBrand(color);
      setLogo(b?.contact.logo_url ?? null);
      setSaved(s);
      setName(s.name);
      // A fresh start: the brand's initials on its color
      setD(s.icon ? s.design : { ...s.design, text: s.design.text || initialsOf(businessName), background: color });
    }, (e: Error) => setError(e.message));
  }, [businessId, businessName, host]);

  // Redraw the preview as the design changes
  useEffect(() => {
    if (!d || !canvas.current) return;
    let live = true;
    draw(canvas.current, d).then(() => {
      if (!live) return;
      try {
        setPreview(canvas.current!.toDataURL("image/png"));
        setError(undefined);
      } catch {
        setError("This picture can't be used in an icon. Upload it here instead.");
      }
    }, (e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [d]);

  if (!d) return <Card title="App icon"><p className="text-sm text-slate-500">{error ?? "Loading…"}</p></Card>;
  const set = (patch: Partial<IconDesign>) => { setD({ ...d, ...patch }); setDone(false); };
  const label = name.trim() || (businessName.length > 12 ? businessName.split(/\s+/)[0]!.slice(0, 12) : businessName);

  async function uploadPicture(file: File | undefined, kind: Kind) {
    if (!file) return;
    setBusy("Uploading…");
    try {
      set({ kind, image: await uploadPhoto(businessId, file), ...(kind === "upload" ? { scale: 70 } : {}) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!canvas.current || !d) return;
    setBusy("Saving…");
    setError(undefined);
    try {
      await draw(canvas.current, d);
      const blob = await new Promise<Blob | null>((r) => canvas.current!.toBlob(r, "image/png"));
      if (!blob) throw new Error("Couldn't make the icon");
      const icon = await uploadPhoto(businessId, new File([blob], "app-icon.png", { type: "image/png" }));
      setSaved(await api<AppSettings>(`/businesses/${businessId}/app`, { method: "PUT", body: JSON.stringify({ icon, name: name.trim(), design: d }) }));
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const tab = (k: Kind, text: string) => (
    <button key={k} type="button" onClick={() => set({ kind: k, ...(k === "logo" && logo && !d.image ? { image: logo } : {}) })}
      className={`rounded-lg px-3 py-2 text-sm font-semibold ${d.kind === k ? "bg-indigo-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"}`}>{text}</button>
  );
  const field = "block text-sm font-medium text-slate-700";

  return (
    <Card title="App icon" description="Design the icon customers see on their home screen. Phones round the corners for you.">
      <canvas ref={canvas} width={SIZE} height={SIZE} className="hidden" />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          <div>
            <p className={field}>Start from</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {presets(brand, businessName, logo).map(([n, p]) => (
                <button key={n} type="button" onClick={() => set(p)} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">{n}</button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {tab("initials", "Letters")}{tab("symbol", "Emoji")}{logo && tab("logo", "Logo")}{tab("upload", "Your own picture")}
          </div>

          {d.kind === "initials" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={field}>Letters (up to 3)
                <input value={d.text} maxLength={3} onChange={(e) => set({ text: e.target.value })} className={`mt-1 ${inputClass}`} />
              </label>
              <label className={field}>Lettering
                <select value={d.font} onChange={(e) => set({ font: e.target.value as Font })} className={`mt-1 ${inputClass}`}>
                  {Object.entries(FONTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={d.bold} onChange={(e) => set({ bold: e.target.checked })} /> Bold</label>
            </div>
          )}
          {d.kind === "symbol" && (
            <div>
              <div className="flex flex-wrap gap-1.5">
                {SYMBOLS.map((x) => (
                  <button key={x} type="button" onClick={() => set({ symbol: x })}
                    className={`size-11 rounded-lg text-2xl ${d.symbol === x ? "bg-indigo-100 ring-2 ring-indigo-500" : "bg-slate-50 hover:bg-slate-100"}`}>{x}</button>
                ))}
              </div>
              <label className={`${field} mt-3`}>Or type any emoji
                <input value={d.symbol} maxLength={8} onChange={(e) => set({ symbol: e.target.value })} className={`mt-1 w-32 ${inputClass}`} />
              </label>
            </div>
          )}
          {(d.kind === "logo" || d.kind === "upload") && (
            <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 ${busy ? "pointer-events-none opacity-60" : ""}`}>
              {d.kind === "logo" ? "Use a different logo" : d.image ? "Choose another picture" : "Choose a picture"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void uploadPicture(e.target.files?.[0], d.kind); e.target.value = ""; }} />
            </label>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <label className={field}>Background
              <input type="color" value={d.background} onChange={(e) => set({ background: e.target.value })} className="mt-1 h-11 w-full cursor-pointer rounded-lg" />
            </label>
            <label className={field}>
              <span className="flex items-center gap-2"><input type="checkbox" checked={!!d.background2} onChange={(e) => set({ background2: e.target.checked ? "#ec4899" : null })} /> Gradient to</span>
              <input type="color" disabled={!d.background2} value={d.background2 ?? "#ec4899"} onChange={(e) => set({ background2: e.target.value })} className="mt-1 h-11 w-full cursor-pointer rounded-lg disabled:opacity-30" />
            </label>
            {d.kind === "initials" && (
              <label className={field}>Letter color
                <input type="color" value={d.foreground} onChange={(e) => set({ foreground: e.target.value })} className="mt-1 h-11 w-full cursor-pointer rounded-lg" />
              </label>
            )}
          </div>
          <label className={field}>Size: {d.scale}%
            <input type="range" min={30} max={100} value={d.scale} onChange={(e) => set({ scale: Number(e.target.value) })} className="mt-2 w-full" />
          </label>
          <label className={field}>Name under the icon <span className="font-normal text-slate-500">(12 letters fit best)</span>
            <input value={name} maxLength={12} placeholder={label} onChange={(e) => { setName(e.target.value); setDone(false); }} className={`mt-1 w-56 ${inputClass}`} />
          </label>
          <ErrorNote>{error}</ErrorNote>
          <div className="flex items-center gap-3">
            <Button onClick={save} disabled={!!busy || !preview}>{busy ?? "Save icon"}</Button>
            {done && <span className="text-sm text-emerald-700">✓ Saved. New installs get it right away; installed apps update on their own.</span>}
            {!done && saved?.icon && <span className="text-xs text-slate-500">Your current icon is in use until you save.</span>}
          </div>
        </div>

        {/* How it looks on devices */}
        <div className="space-y-4">
          <div className="rounded-3xl bg-gradient-to-br from-sky-400 via-indigo-500 to-fuchsia-500 p-6">
            <div className="grid grid-cols-3 gap-5">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex flex-col items-center gap-1.5">
                  {i === 4 && preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview} alt="Your app icon" className="size-16 rounded-[22%] shadow-lg" />
                  ) : (
                    <span className="size-16 rounded-[22%] bg-white/25" />
                  )}
                  <span className={`max-w-16 truncate text-[11px] font-medium ${i === 4 ? "text-white" : "text-white/60"}`}>{i === 4 ? label : "App"}</span>
                </div>
              ))}
            </div>
            <p className="mt-4 text-center text-xs text-white/80">iPhone home screen</p>
          </div>
          {preview && (
            <div className="flex items-end justify-around rounded-2xl bg-slate-100 p-4 text-center text-xs text-slate-500">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span><img src={preview} alt="" className="mx-auto size-14 rounded-full shadow" /><span className="mt-1 block">Android</span></span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span><img src={preview} alt="" className="mx-auto size-14 rounded-[22%] shadow-md" /><span className="mt-1 block">Mac</span></span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span><img src={preview} alt="" className="mx-auto size-14 rounded-md shadow" /><span className="mt-1 block">Windows</span></span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
