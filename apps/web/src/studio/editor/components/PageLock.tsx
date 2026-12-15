import { useEffect, useState } from "react";
import type { Page } from "@kiki-studio/schema";
import { useEditor, useHost } from "../context";
import { CheckField, TextField } from "./fields";

/** 🔒 Password-protect a page: the switch and hint live in the design; the password goes to the host only. */
export function PageLockFields({ page, home }: { page: Page; home: boolean }) {
  const { pageLocks } = useHost();
  const commit = useEditor((s) => s.commit);
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNote(null);
    setPassword("");
    if (!pageLocks) return;
    let live = true;
    pageLocks.list().then((ids) => live && setHasPassword(ids.includes(page.id))).catch(() => live && setHasPassword(null));
    return () => { live = false; };
  }, [pageLocks, page.id]);

  if (!pageLocks) return null;
  if (home || page.collection) {
    return <p className="bs-hint">🔒 {home ? "The home page" : "Item pages"} can't be password-protected. Make a separate page for private things.</p>;
  }
  const locked = !!page.lock;
  const setLock = (lock: Page["lock"]) => commit((d) => ({ ...d, pages: d.pages.map((p) => (p.id === page.id ? { ...p, lock } : p)) }), `lock:${page.id}`);

  const save = async () => {
    if (password.length < 6) return setNote({ ok: false, text: "Use at least 6 characters (longer is safer)" });
    setBusy(true);
    try {
      await pageLocks.set(page.id, password);
      setHasPassword(true);
      setPassword("");
      setNote({ ok: true, text: hasPassword ? "Password changed. Visitors who opened the page need the new one." : "Password saved." });
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : "Couldn't save the password" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bs-pagelock">
      <CheckField label="🔒 Password-protect this page" checked={locked} onChange={(on) => setLock(on ? { hint: page.lock?.hint } : undefined)} />
      {locked && (
        <>
          <p className="bs-hint" style={{ marginTop: 0 }}>
            Visitors see a password box until they type the password, then the page stays open for them for 30 days.
            It's hidden from search engines. Takes effect when you publish.
          </p>
          {hasPassword === false && <p className="bs-pagelock-warn" role="alert">⚠️ Set a password, or nobody can open this page.</p>}
          <form className="bs-row" style={{ alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <label className="bs-field" style={{ flex: 1 }}>
              <span className="bs-field-label">{hasPassword ? "New password" : "Password"}</span>
              <input className="bs-input" type="password" autoComplete="new-password" maxLength={100} value={password}
                placeholder={hasPassword ? "••••••• (set)" : "At least 6 characters"} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button type="submit" className="bs-btn" disabled={busy || !password} style={{ marginBottom: 8 }}>{hasPassword ? "Change" : "Save"}</button>
          </form>
          {note && <p className={note.ok ? "bs-hint" : "bs-pagelock-warn"} role={note.ok ? "status" : "alert"}>{note.text}</p>}
          <TextField label="Message on the password screen (optional)" value={page.lock?.hint ?? ""}
            onChange={(hint) => setLock({ hint: hint.slice(0, 120) || undefined })} />
          <p className="bs-hint">Lists, reusable components and pictures used here are shared with the rest of the site, so keep private things in this page's own blocks.</p>
        </>
      )}
    </div>
  );
}
