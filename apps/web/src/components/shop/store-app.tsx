"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/** Registers the store's service worker (the installed app's offline page). */
export function RegisterApp({ base }: { base: string }) {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => {});
  }, [base]);
  return null;
}

interface InstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const noSubscribe = () => () => {};

type Device = "iphone" | "android" | "mac" | "windows" | "other";
function detect(): Device {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iphone";
  if (/Android/.test(ua)) return "android";
  if (/Macintosh/.test(ua)) return "mac";
  if (/Windows/.test(ua)) return "windows";
  return "other";
}

const STEPS: Record<Device, { title: string; steps: string[] }> = {
  iphone: { title: "iPhone and iPad", steps: ["Open this page in Safari.", "Tap the Share button (the square with an arrow).", "Tap “Add to Home Screen”, then “Add”."] },
  android: { title: "Android", steps: ["Open this page in Chrome.", "Tap the ⋮ menu at the top right.", "Tap “Install app” (or “Add to Home screen”)."] },
  mac: { title: "Mac", steps: ["In Safari: File menu → “Add to Dock”.", "In Chrome: the install icon at the right of the address bar."] },
  windows: { title: "Windows", steps: ["In Edge or Chrome: the install icon at the right of the address bar.", "Or the ⋯ menu → “Apps” → “Install this site as an app”."] },
  other: { title: "Your device", steps: ["Open your browser's menu and look for “Install app” or “Add to Home Screen”."] },
};

/** "Get our app": one tap where the browser allows it, else simple steps for this device (and the others). */
export function InstallApp({ name, icon, playUrl, appStoreUrl }: { name: string; icon: string; playUrl?: string | null; appStoreUrl?: string | null }) {
  const device = useSyncExternalStore(noSubscribe, detect, () => undefined);
  const standalone = useSyncExternalStore(noSubscribe, () => window.matchMedia("(display-mode: standalone)").matches, () => false);
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [justInstalled, setInstalled] = useState(false);
  const installed = standalone || justInstalled;

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    if ((await prompt.userChoice).outcome === "accepted") setInstalled(true);
    setPrompt(null);
  };

  const order: Device[] = device ? [device, ...(["iphone", "android", "mac", "windows"] as Device[]).filter((d) => d !== device)] : ["iphone", "android", "mac", "windows"];
  return (
    <div className="mx-auto max-w-2xl px-6 py-14">
      <div className="flex items-center gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={icon} alt="" className="size-20 rounded-2xl shadow-md ring-1 ring-slate-200" />
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Get the {name} app</h1>
          <p className="mt-1 text-slate-600">Free. One tap from your home screen, and it opens full screen like any app.</p>
        </div>
      </div>
      {(playUrl || appStoreUrl) && (
        <div className="mt-8 flex flex-wrap gap-3">
          {appStoreUrl && (
            <a href={appStoreUrl} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl bg-black px-5 py-3 text-white hover:bg-slate-800">
              <span className="text-2xl" aria-hidden>🍏</span><span className="leading-tight"><span className="block text-[11px]">Download on the</span><span className="block text-lg font-semibold">App Store</span></span>
            </a>
          )}
          {playUrl && (
            <a href={playUrl} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl bg-black px-5 py-3 text-white hover:bg-slate-800">
              <span className="text-2xl" aria-hidden>▶</span><span className="leading-tight"><span className="block text-[11px]">GET IT ON</span><span className="block text-lg font-semibold">Google Play</span></span>
            </a>
          )}
          <p className="w-full text-sm text-slate-500">Or install it straight from this page:</p>
        </div>
      )}
      {installed ? (
        <p className="mt-8 rounded-xl bg-emerald-50 px-5 py-4 font-medium text-emerald-800">✓ It&apos;s installed. Look for the {name} icon on your device.</p>
      ) : prompt ? (
        <button onClick={install} className="mt-8 w-full rounded-xl bg-[var(--store)] px-6 py-4 text-lg font-semibold text-white shadow-sm hover:opacity-90">Install the app</button>
      ) : null}
      <div className="mt-8 space-y-4">
        {order.filter((d) => d !== "other").map((d, i) => (
          <section key={d} className={`rounded-2xl p-5 ring-1 ${i === 0 && device ? "ring-2 ring-[var(--store)]" : "ring-slate-200"}`}>
            <h2 className="font-semibold text-slate-900">{STEPS[d].title}{i === 0 && device && device !== "other" ? " (this device)" : ""}</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-700">{STEPS[d].steps.map((s) => <li key={s}>{s}</li>)}</ol>
          </section>
        ))}
      </div>
    </div>
  );
}
