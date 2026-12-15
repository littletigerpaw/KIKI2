import { useState } from "react";
import { addRedirect, cleanRedirectPath, cleanRedirectTarget, redirectProblems, removeRedirect } from "@kiki-studio/schema";
import { useEditor, useHost } from "../context";
import { CheckField, Section } from "./fields";

/** Redirects (old addresses → where things are now) and the site's own Not found page. */
/** Privacy: ask visitors before loading videos, maps and embeds that can set cookies. */
export function PrivacySection() {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const on = !!doc.theme.privacy?.askFirst;
  const outside = Object.values(doc.nodes).filter((n) => n.type === "video" || n.type === "map" || n.type === "embed").length;
  return (
    <Section title="Privacy">
      <CheckField label="Ask visitors before loading videos, maps and embeds" checked={on}
        onChange={(v) => commit((d) => ({ ...d, theme: { ...d.theme, privacy: v ? { askFirst: true } : undefined } }), "privacy")} />
      <p className="bs-hint" style={{ marginTop: 0 }}>
        YouTube, Google Maps and other embeds can set cookies and see who visits. When this is on they show a card with a
        Load button until the visitor agrees; agreeing to your cookie banner loads them all. Recommended if you have
        visitors in Europe, the UK or California.{outside ? ` Your site has ${outside} of these blocks.` : ""}
      </p>
      <p className="bs-hint">Add a 🍪 Cookie settings link (pick it in any button's Goes to) so visitors can change their mind.</p>
    </Section>
  );
}

export function RedirectsSection() {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const { knownPaths } = useHost();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const list = doc.redirects ?? [];
  const problems = new Map(redirectProblems(doc, knownPaths).map((p) => [p.from, p.message]));
  const pages = doc.pages.filter((p, i) => i > 0 && !p.collection);

  const add = () => {
    const f = cleanRedirectPath(from), t = cleanRedirectTarget(to);
    if (!f || f === "/") return setError("Type the old address, like /specials or /blog/*");
    if (!t) return setError("Type where it goes: a page address like /menu, or a website starting with https://");
    if (doc.pages.some((p) => p.path === f)) return setError(`${f} is one of your pages, so a redirect from it would never happen`);
    if (f.endsWith("/*") !== t.endsWith("/*") && t.endsWith("/*")) return setError("Only an old address ending in /* can go to one ending in /*");
    setError("");
    commit((d) => addRedirect(d, f, t));
    setFrom("");
    setTo("");
  };

  return (
    <Section title="Redirects and Not found">
      <p className="bs-hint" style={{ marginTop: 0 }}>
        Old addresses that send visitors (and Google) on to the right page. One is added by itself whenever you change a page's address.
      </p>
      {list.length > 0 && (
        <ul className="bs-redirects" aria-label="Redirects">
          {list.map((r) => (
            <li key={r.from} title={problems.get(r.from) ?? `${r.from} → ${r.to}`}>
              {problems.has(r.from) && <span aria-label="Problem">⚠️</span>}
              <code>{r.from}</code><span aria-hidden>→</span><code>{r.to}</code>
              <button type="button" className="bs-link" aria-label={`Remove the redirect from ${r.from}`} onClick={() => commit((d) => removeRedirect(d, r.from))}>✕</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); add(); }}>
        <div className="bs-row">
          <label className="bs-field"><span className="bs-field-label">Old address</span>
            <input className="bs-input" value={from} placeholder="/specials" onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="bs-field"><span className="bs-field-label">Goes to</span>
            <input className="bs-input" value={to} placeholder="/menu" list="bs-redirect-pages" onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        <datalist id="bs-redirect-pages">{doc.pages.map((p) => <option key={p.id} value={p.path.replace(/\/:item$/, "/*")}>{p.name}</option>)}</datalist>
        {error && <p className="bs-pagelock-warn" role="alert">{error}</p>}
        <button type="submit" className="bs-btn" disabled={!from || !to}>＋ Add redirect</button>
      </form>
      <p className="bs-hint">End an address with /* for everything under it: /blog/* → /news/* sends /blog/opening-day to /news/opening-day.</p>

      <label className="bs-field"><span className="bs-field-label">Not found page (for addresses that aren't anything)</span>
        <select className="bs-input" value={doc.notFoundPage ?? ""} onChange={(e) => { const id = e.target.value; commit((d) => ({ ...d, notFoundPage: id || undefined })); }}>
          <option value="">KIKI's plain "Not found"</option>
          {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <p className="bs-hint">Make a page with a friendly message and links to your best pages, then pick it here. It's hidden from Google and menus.</p>
    </Section>
  );
}
