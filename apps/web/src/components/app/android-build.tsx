"use client";

import { useEffect, useState } from "react";
import { Button, ErrorNote } from "@/components/ui";
import { api } from "@/lib/api";
import { API_URL } from "@/lib/config";
import { getEmail } from "@/lib/session";

interface Build { id: string; platform: string; status: "queued" | "building" | "ready" | "failed"; version_code: number; version_name: string; package: string; size_bytes: number | null; error: string | null; created_at: string; finished_at: string | null }

const mb = (n: number | null) => (n ? `${(n / 1_000_000).toFixed(1)} MB` : "");

/** "Build my Android app": KIKI builds the finished, signed app file; the business downloads it and uploads it
 * in its own Play Console. Updates are built the same way (same signing key, next version number). */
export function AndroidBuild({ businessId, manager }: { businessId: string; manager: boolean }) {
  const [builds, setBuilds] = useState<Build[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const latest = builds?.find((b) => b.platform === "android");
  const lastReady = builds?.find((b) => b.platform === "android" && b.status === "ready");
  const working = latest?.status === "queued" || latest?.status === "building";

  useEffect(() => {
    const load = () => api<Build[]>(`/businesses/${businessId}/app-builds`).then(setBuilds, (e: Error) => setError(e.message));
    load();
    // While it's being built, check every few seconds
    const timer = setInterval(() => working && load(), 5000);
    return () => clearInterval(timer);
  }, [businessId, working]);

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      const b = await api<Build>(`/businesses/${businessId}/app-builds/android`, { method: "POST" });
      setBuilds([b, ...(builds ?? [])]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function download(b: Build) {
    setError(undefined);
    const res = await fetch(`${API_URL}/businesses/${businessId}/app-builds/${b.id}/download`, { headers: { Authorization: `Bearer dev:${getEmail()}` } });
    if (!res.ok) return setError("Couldn't download the app file. Please try again.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await res.blob());
    link.download = `android-app-v${b.version_code}.aab`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  if (!builds) return <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <div className="space-y-3">
      {working ? (
        <p className="flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-indigo-900">
          <span className="size-3 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-700" aria-hidden />
          {latest!.status === "queued" ? "Waiting for the builder…" : "Building your app. This usually takes a few minutes; you can leave this page."}
        </p>
      ) : latest?.status === "failed" ? (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800">The last build didn&apos;t finish. Try again; if it keeps happening, KIKI support can see what went wrong.</p>
      ) : null}
      {lastReady && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-emerald-50 px-3 py-2">
          <span className="text-emerald-900">✓ Version {lastReady.version_name} is ready {lastReady.size_bytes ? `(${mb(lastReady.size_bytes)})` : ""}</span>
          {manager && <Button type="button" onClick={() => download(lastReady)} className="!py-1.5 !text-sm">Download the app file (.aab)</Button>}
        </div>
      )}
      {manager && !working && (
        <Button type="button" variant={lastReady ? "secondary" : "primary"} onClick={start} disabled={busy}>
          {busy ? "Starting…" : lastReady ? "Build an update" : "Build my Android app"}
        </Button>
      )}
      {latest && <p className="text-xs text-slate-500">App ID: <span className="font-mono">{latest.package}</span>. It can&apos;t change once your app is in Google Play.</p>}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
