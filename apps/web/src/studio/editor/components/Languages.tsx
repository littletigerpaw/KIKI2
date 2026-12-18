import { useEffect, useState } from "react";
import { LANGUAGES, languageName, languageNative, mainLanguage, otherLanguages, setLanguages, setTranslations, translationProgress } from "@kiki-studio/schema";
import { useEditor, useEditorStore, useHost } from "../context";

const BATCH = 60;

/** ✨ Translates everything not translated yet into a language, in batches, with progress. */
export function useAutoTranslate() {
  const { ai } = useHost();
  const store = useEditorStore();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const run = async (lang: string) => {
    if (!ai?.translate) return;
    setError(undefined);
    const { missing } = translationProgress(store.getState().doc, lang);
    if (!missing.length) return;
    let done = 0;
    try {
      for (let i = 0; i < missing.length; i += BATCH) {
        const batch = missing.slice(i, i + BATCH);
        setBusy(`Translating into ${languageName(lang)}: ${Math.round((done / missing.length) * 100)}%`);
        const out = await ai.translate(languageName(lang), batch.map((m, k) => ({ id: String(k), text: m.value })));
        const byId = new Map(out.map((o) => [o.id, o.text]));
        const items = batch.map((m, k) => ({ nodeId: m.nodeId, pageId: m.pageId, itemRef: m.itemRef, site: m.site, key: m.key, text: byId.get(String(k)) ?? "" })).filter((x) => x.text.trim());
        store.getState().commit((d) => setTranslations(d, lang, items));
        done += batch.length;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Translation isn't available right now");
    } finally {
      setBusy(undefined);
    }
  };
  return { run, busy, error, available: !!ai?.translate };
}

/** 🌐 Languages: the site's main language, more languages, how much is translated, and AI translation. */
export function LanguagesPanel() {
  const open = useEditor((s) => s.languagesOpen);
  const setOpen = useEditor((s) => s.setLanguagesOpen);
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const setLang = useEditor((s) => s.setLang);
  const lang = useEditor((s) => s.lang);
  const showDialog = useEditor((s) => s.showDialog);
  const auto = useAutoTranslate();
  const [adding, setAdding] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".bs-dialog") && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);
  if (!open) return null;

  const main = mainLanguage(doc);
  const others = otherLanguages(doc);
  const add = (code: string) => {
    if (!code) return;
    commit((d) => setLanguages(d, mainLanguage(d), [...otherLanguages(d), code]));
    setAdding("");
  };
  const remove = (code: string) => showDialog({
    message: `Take ${languageName(code)} off the site? Its translations are kept, in case you add it back.`, okLabel: "Remove language", danger: true,
    onOk: () => { commit((d) => setLanguages(d, mainLanguage(d), otherLanguages(d).filter((c) => c !== code))); if (lang === code) setLang(null); },
  });

  return (
    <div className="bs-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="bs-modal bs-languages" role="dialog" aria-modal="true" aria-label="Languages" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">🌐 Languages</h2>
            <p className="bs-modal-sub">One design, several languages. Each language gets its own addresses (like /fr/about), a switcher in your menu, and tags so Google shows the right one. Anything not translated yet shows in your main language.</p>
          </div>
          <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        <div className="bs-lang-body">
          <label className="bs-field">
            <span className="bs-field-label">The site is written in</span>
            <select className="bs-input" value={main}
              onChange={(e) => { const m = e.target.value; commit((d) => setLanguages(d, m, otherLanguages(d))); setLang(null); }}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name} · {l.native}</option>)}
            </select>
          </label>

          <h3 className="bs-panel-title" style={{ padding: 0 }}>More languages</h3>
          {others.length === 0 && <p className="bs-hint">None yet. Add one below.</p>}
          <ul className="bs-lang-list">
            {others.map((code) => {
              const p = translationProgress(doc, code);
              const pct = p.total ? Math.round((p.done / p.total) * 100) : 100;
              return (
                <li key={code}>
                  <div className="bs-lang-name">
                    <strong>{languageNative(code)}</strong> <em>{languageName(code)} · /{code}/</em>
                    <span className="bs-lang-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${languageName(code)} translated`}>
                      <i style={{ width: `${pct}%` }} />
                    </span>
                    <em>{pct}% translated{p.total - p.done ? ` · ${p.total - p.done} left` : ""}</em>
                  </div>
                  <div className="bs-row" style={{ gap: 6 }}>
                    <button type="button" className="bs-btn" onClick={() => { setLang(code); setOpen(false); }}>✎ Edit in {languageNative(code)}</button>
                    {auto.available && p.done < p.total && (
                      <button type="button" className="bs-btn is-primary" disabled={!!auto.busy} onClick={() => void auto.run(code)}>✨ Translate the rest</button>
                    )}
                    <button type="button" className="bs-btn is-danger" title={`Remove ${languageName(code)}`} onClick={() => remove(code)}>✕</button>
                  </div>
                </li>
              );
            })}
          </ul>
          {auto.busy && <p className="bs-ai-progress" aria-live="polite"><span className="bs-spinner" aria-hidden /> {auto.busy}</p>}
          {auto.error && <p className="bs-upload-error">{auto.error}</p>}

          {others.length < 10 && (
            <div className="bs-row" style={{ gap: 8, alignItems: "flex-end" }}>
              <label className="bs-field" style={{ flex: 1 }}>
                <span className="bs-field-label">Add a language</span>
                <select className="bs-input" value={adding} onChange={(e) => setAdding(e.target.value)}>
                  <option value="">Choose…</option>
                  {LANGUAGES.filter((l) => l.code !== main && !others.includes(l.code)).map((l) => <option key={l.code} value={l.code}>{l.name} · {l.native}</option>)}
                </select>
              </label>
              <button type="button" className="bs-btn is-primary" disabled={!adding} onClick={() => add(adding)}>Add</button>
            </div>
          )}
          <p className="bs-hint">To translate by hand, choose ✎ Edit, then type on the page as usual: you change only the words, and the layout, colors and photos stay the same in every language.</p>
        </div>
      </div>
    </div>
  );
}

/** Over the canvas while editing another language. */
export function LanguageBanner() {
  const lang = useEditor((s) => s.lang);
  const doc = useEditor((s) => s.doc);
  const setLang = useEditor((s) => s.setLang);
  const auto = useAutoTranslate();
  if (!lang) return null;
  const p = translationProgress(doc, lang);
  return (
    <div className="bs-component-banner bs-lang-banner" role="status">
      <span>🌐 Editing <strong>{languageNative(lang)}</strong> ({Math.round((p.done / Math.max(1, p.total)) * 100)}% translated): type to translate. Layout, colors and photos are shared by every language.</span>
      <span className="bs-row" style={{ gap: 6 }}>
        {auto.available && p.done < p.total && <button type="button" className="bs-btn" disabled={!!auto.busy} onClick={() => void auto.run(lang)}>{auto.busy ?? "✨ Translate the rest"}</button>}
        <button type="button" className="bs-btn is-primary" onClick={() => setLang(null)}>Back to {languageName(mainLanguage(doc))}</button>
      </span>
      {auto.error && <span className="bs-upload-error">{auto.error}</span>}
    </div>
  );
}

/** A page's name and search texts in the language being edited. */
export function PageTranslation({ pageId }: { pageId: string }) {
  const lang = useEditor((s) => s.lang);
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  if (!lang) return null;
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page) return null;
  const t = doc.translations?.[lang]?.pages?.[pageId] ?? {};
  const set = (key: "name" | "title" | "description", text: string) =>
    commit((d) => setTranslations(d, lang, [{ pageId, key, text }]), `pagetr:${lang}:${pageId}:${key}`);
  return (
    <div className="bs-lang-page">
      <h4 className="bs-subhead">This page in {languageNative(lang)}</h4>
      {(["name", "title", "description"] as const).map((key) => {
        const original = key === "name" ? page.name : key === "title" ? page.seo?.title : page.seo?.description;
        if (key !== "name" && !original) return null;
        return (
          <label key={key} className="bs-field">
            <span className="bs-field-label">{key === "name" ? "Page name (menu label)" : key === "title" ? "Title in Google" : "Description"}</span>
            <input className="bs-input" value={t[key] ?? ""} placeholder={original} maxLength={key === "description" ? 170 : key === "title" ? 70 : 60} onChange={(e) => set(key, e.target.value)} />
          </label>
        );
      })}
    </div>
  );
}
