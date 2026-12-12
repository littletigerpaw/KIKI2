"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useBusiness } from "@/components/business-context";
import { AppIconDesigner } from "@/components/app/icon-designer";
import { Card } from "@/components/ui";
import { siteUrl } from "@/lib/industries";

/** The business's app: every KIKI store installs like an app (free), plus where app-store publishing stands. */
export default function AppPage() {
  const { business } = useBusiness();
  const primary = business.domains.find((d) => d.is_primary);
  const site = primary ? siteUrl(primary.hostname) : null;
  const installUrl = site ? `${site}/app` : null;
  const [qr, setQr] = useState<string>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (installUrl) QRCode.toDataURL(installUrl, { margin: 1, width: 320 }).then(setQr, () => {});
  }, [installUrl]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Your app</h1>
        <p className="text-sm text-slate-500">Your site is also an app. Customers add it to their phone or computer in a few taps, for free.</p>
      </div>

      <Card title="Share your app" description="Customers open this link (or scan the code) and install it. It gets your icon and opens full screen, with an offline page if they lose signal.">
        {installUrl ? (
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img src={qr} alt="QR code to install the app" className="size-40 rounded-lg ring-1 ring-slate-200" />}
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${site}/app-icon/192`} alt="" className="size-14 rounded-xl ring-1 ring-slate-200" />
                <div>
                  <p className="font-semibold text-slate-900">{business.name}</p>
                  <p className="text-xs text-slate-500">Your app icon: your logo, or your initials on your brand color</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => navigator.clipboard.writeText(installUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500">{copied ? "Copied ✓" : "Copy the link"}</button>
                <a href={installUrl} target="_blank" rel="noreferrer" className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">Open the install page ↗</a>
              </div>
              <p className="text-xs text-slate-500">Also linked as “📱 Get our app” at the bottom of every page of your site.</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Set up your site address first.</p>
        )}
      </Card>

      <AppIconDesigner businessId={business.id} businessName={business.name} host={primary?.hostname ?? null} industry={business.industry} />

      <Card title="Works on" description="The same app, everywhere, with nothing to download from a store.">
        <ul className="grid gap-3 text-sm sm:grid-cols-2">
          {[["📱", "iPhone and iPad", "Safari → Share → Add to Home Screen"], ["🤖", "Android phones and tablets", "One tap: “Install app”"],
            ["💻", "Mac", "Safari → Add to Dock, or Chrome's install button"], ["🖥️", "Windows", "Edge or Chrome's install button"]].map(([icon, title, how]) => (
            <li key={title} className="flex gap-3 rounded-lg bg-slate-50 p-3">
              <span className="text-xl" aria-hidden>{icon}</span>
              <span><span className="block font-medium text-slate-900">{title}</span><span className="text-slate-500">{how}</span></span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Google Play and the App Store" description="Listing your app in the stores is coming.">
        <div className="space-y-2 text-sm text-slate-600">
          <p>Store listings need a developer account in your business&apos;s name (Google Play: a one-time $25; Apple: $99 a year) and a review by Google and Apple, which usually takes a few days.</p>
          <p>Your installable app above works today on every phone and computer, with no account and no review.</p>
        </div>
      </Card>
    </div>
  );
}
