"use client";

import { useEffect, useState } from "react";
import { Button, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";

interface Apple { connected: boolean; key_id: string | null; team_id: string | null; bundle_id: string; note: string | null }
interface Build { id: string; platform: string; status: "queued" | "building" | "ready" | "failed"; version_name: string; created_at: string }

function CopyText({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
      className="ml-2 rounded px-2 py-0.5 text-xs font-semibold text-indigo-600 ring-1 ring-indigo-200 hover:bg-indigo-50">{done ? "Copied ✓" : "Copy"}</button>
  );
}

/** Connect the business's own Apple account with an App Store Connect API key (checked, then stored encrypted). */
export function AppleConnect({ businessId, manager, onChange }: { businessId: string; manager: boolean; onChange: (a: Apple) => void }) {
  const [apple, setApple] = useState<Apple>();
  const [v, setV] = useState({ issuer_id: "", key_id: "", team_id: "", private_key: "", file: "" });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Apple>(`/businesses/${businessId}/apple-connect`).then((a) => { setApple(a); onChange(a); }, (e: Error) => setError(e.message));
    // onChange is the parent's setter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);

  async function connect() {
    setBusy(true);
    setError(undefined);
    try {
      const a = await api<Apple>(`/businesses/${businessId}/apple-connect`, { method: "PUT", body: JSON.stringify({
        issuer_id: v.issuer_id.trim(), key_id: v.key_id.trim().toUpperCase(), team_id: v.team_id.trim().toUpperCase(), private_key: v.private_key,
      }) });
      setApple(a);
      onChange(a);
      setV({ issuer_id: "", key_id: "", team_id: "", private_key: "", file: "" }); // the key isn't kept in the page
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    if (!(await confirmAction("Disconnect your Apple account? KIKI forgets the key; you can connect again any time."))) return;
    await api(`/businesses/${businessId}/apple-connect`, { method: "DELETE" });
    const a = { ...apple!, connected: false, key_id: null, note: null };
    setApple(a);
    onChange(a);
  }

  if (!apple) return <p className="text-sm text-slate-500">Loading…</p>;
  if (apple.connected) {
    return (
      <div className="space-y-2">
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900">✓ Connected (key {apple.key_id}, team {apple.team_id}).{apple.note ? ` ${apple.note}` : ""}</p>
        {manager && <button type="button" onClick={disconnect} className="text-xs text-slate-500 hover:text-rose-600">Disconnect</button>}
      </div>
    );
  }
  const field = "block text-xs font-semibold text-slate-600";
  return (
    <div className="space-y-3">
      <ol className="list-decimal space-y-1 pl-5">
        <li>Open <a href="https://appstoreconnect.apple.com/access/integrations/api" target="_blank" rel="noreferrer" className="font-medium text-indigo-600">App Store Connect → Users and Access → Integrations ↗</a>.</li>
        <li>Under <b>Team Keys</b>, press <b>+</b>, name it “KIKI”, choose the <b>App Manager</b> role, and generate it.</li>
        <li>Download the key file (<b>.p8</b>, Apple lets you download it only once) and copy the <b>Issuer ID</b> and <b>Key ID</b>.</li>
        <li>Your <b>Team ID</b> is on <a href="https://developer.apple.com/account#MembershipDetailsCard" target="_blank" rel="noreferrer" className="font-medium text-indigo-600">developer.apple.com → Membership ↗</a>.</li>
      </ol>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={field}>Issuer ID<input value={v.issuer_id} onChange={(e) => setV({ ...v, issuer_id: e.target.value })} placeholder="69a6de70-…" className={`mt-1 font-mono text-xs ${inputClass}`} /></label>
        <label className={field}>Key ID<input value={v.key_id} maxLength={10} onChange={(e) => setV({ ...v, key_id: e.target.value })} placeholder="ABC123DEF4" className={`mt-1 font-mono ${inputClass}`} /></label>
        <label className={field}>Team ID<input value={v.team_id} maxLength={10} onChange={(e) => setV({ ...v, team_id: e.target.value })} placeholder="TEAM123456" className={`mt-1 font-mono ${inputClass}`} /></label>
      </div>
      <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50`}>
        {v.file ? `✓ ${v.file}` : "Choose the .p8 key file"}
        <input type="file" accept=".p8" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) setV({ ...v, private_key: await f.text(), file: f.name });
          e.target.value = "";
        }} />
      </label>
      <ErrorNote>{error}</ErrorNote>
      {manager && (
        <Button type="button" onClick={connect} disabled={busy || !v.issuer_id || !v.key_id || !v.team_id || !v.private_key}>{busy ? "Checking with Apple…" : "Connect my Apple account"}</Button>
      )}
      <p className="text-xs text-slate-500">KIKI checks the key with Apple, stores it encrypted, and only uses it to build and upload your own app. You can disconnect it, or revoke it in App Store Connect, any time.</p>
    </div>
  );
}

/** "Build and upload my iPhone app": KIKI builds it and uploads it straight into the business's App Store Connect. */
export function IosBuild({ businessId, manager, ready }: { businessId: string; manager: boolean; ready: boolean }) {
  const [builds, setBuilds] = useState<Build[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const ios = builds?.filter((b) => b.platform === "ios") ?? [];
  const latest = ios[0];
  const lastReady = ios.find((b) => b.status === "ready");
  const working = latest?.status === "queued" || latest?.status === "building";

  useEffect(() => {
    const load = () => api<Build[]>(`/businesses/${businessId}/app-builds`).then(setBuilds, (e: Error) => setError(e.message));
    load();
    const timer = setInterval(() => working && load(), 5000);
    return () => clearInterval(timer);
  }, [businessId, working]);

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      const b = await api<Build>(`/businesses/${businessId}/app-builds/ios`, { method: "POST" });
      setBuilds([b, ...(builds ?? [])]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <p className="text-slate-500">Connect your Apple account first (step 2).</p>;
  return (
    <div className="space-y-3">
      {working ? (
        <p className="flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-indigo-900">
          <span className="size-3 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-700" aria-hidden />
          Building and uploading your iPhone app. This takes about 10 to 20 minutes; you can leave this page.
        </p>
      ) : latest?.status === "failed" ? (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800">The last upload didn&apos;t finish. Make sure you created the app in App Store Connect (step 3), then try again. KIKI support can see what went wrong.</p>
      ) : null}
      {lastReady && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900">✓ Version {lastReady.version_name} is in your App Store Connect. Apple takes a few minutes to process it.</p>}
      {manager && !working && (
        <Button type="button" variant={lastReady ? "secondary" : "primary"} onClick={start} disabled={busy}>
          {busy ? "Starting…" : lastReady ? "Build and upload an update" : "Build and upload my iPhone app"}
        </Button>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

export { CopyText };
