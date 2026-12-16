import { CardButton } from "./fields";
import { useEffect, useMemo, useRef, useState } from "react";
import { DesignRenderer } from "@kiki-studio/renderer";
import { buildAiPage, buildPage, pagePresets, type PagePreset } from "@kiki-studio/templates";
import { useEditor, useEditorStore, useHost } from "../context";
import { pageText } from "./AiTools";

const STEPS = ["Reading your description…", "Planning the sections…", "Writing the words…", "Building it in your style…"];
const EXAMPLES = ["Our team, with a short bio for each person", "Kids' summer camp: what we do, prices and questions parents ask", "Gift cards: why they make a great present and how they work"];

/** ✨ Describe a page and the AI plans and writes it; it's built from the ready-made sections in the site's look. */
function AiPageBuilder() {
  const { ai } = useHost();
  const store = useEditorStore();
  const pageIdea = useEditor((s) => s.pageIdea);
  const [idea, setIdea] = useState(pageIdea);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string>();
  const started = useRef(false);

  const build = async (description: string) => {
    if (!ai?.page) return;
    const text = description.trim();
    if (text.split(/\s+/).length < 2) return setError("Say a little more about the page (a few words is enough).");
    setBusy(true);
    setError(undefined);
    setStep(0);
    const timer = setInterval(() => setStep((n) => Math.min(STEPS.length - 1, n + 1)), 2200);
    try {
      const s = store.getState();
      const home = s.doc.pages[0];
      const plan = await ai.page(text, `Site: ${s.doc.name}\nPages: ${s.doc.pages.map((p) => p.name).join(", ")}\n\nHome page:\n${home ? pageText(s.doc, home.rootId).slice(0, 3000) : ""}`);
      const { page, nodes } = buildAiPage(store.getState().doc, plan);
      store.getState().addBuiltPage(page, nodes);
      store.getState().setPageIdea("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI page building isn't available right now");
    } finally {
      clearInterval(timer);
      setBusy(false);
    }
  };

  // Described in the ⌘K bar: build it straight away
  useEffect(() => {
    if (pageIdea && !started.current) {
      started.current = true;
      void build(pageIdea);
    }
  }, [pageIdea]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ai?.page) return null;
  return (
    <div className="bs-ai-page">
      <label className="bs-field-label" htmlFor="bs-ai-page-idea">✨ Describe the page you want and AI builds it</label>
      <div className="bs-row" style={{ gap: 8 }}>
        <input id="bs-ai-page-idea" className="bs-input" style={{ flex: 1 }} value={idea} disabled={busy} maxLength={600}
          placeholder="e.g. A page about our dog grooming packages, with prices and common questions"
          onChange={(e) => setIdea(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void build(idea)} />
        <button type="button" className="bs-btn is-primary" disabled={busy || !idea.trim()} onClick={() => void build(idea)}>{busy ? "Building…" : "Build it"}</button>
      </div>
      {busy ? (
        <p className="bs-ai-progress" aria-live="polite"><span className="bs-spinner" aria-hidden /> {STEPS[step]}</p>
      ) : (
        <div className="bs-chips" style={{ marginTop: 8 }}>
          {EXAMPLES.map((x) => <button key={x} type="button" className="bs-chip" onClick={() => setIdea(x)}>{x}</button>)}
        </div>
      )}
      {error && <p className="bs-upload-error">{error}</p>}
    </div>
  );
}

const THUMB_WIDTH = 280;
const PAGE_WIDTH = 1280;

/** "+ Page": a whole ready-made page in the site's look (About, Services, Contact…), or a blank one. */
export function PageGallery() {
  const open = useEditor((s) => s.pagesOpen);
  const setOpenRaw = useEditor((s) => s.setPagesOpen);
  const setPageIdea = useEditor((s) => s.setPageIdea);
  const setOpen = (o: boolean) => { if (!o) setPageIdea(""); setOpenRaw(o); };
  const doc = useEditor((s) => s.doc);
  const addBuiltPage = useEditor((s) => s.addBuiltPage);
  const showDialog = useEditor((s) => s.showDialog);
  const [name, setName] = useState<Record<string, string>>({});

  // Previews follow the current colors and font; built only while the gallery is open
  const previews = useMemo(
    () => (open ? pagePresets.map((preset) => {
      const { page, nodes } = buildPage(doc, preset);
      return { preset, doc: { ...doc, pages: [page], nodes } };
    }) : []),
    [open, doc],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const add = (preset: PagePreset) => {
    const taken = doc.pages.some((pg) => pg.name.toLowerCase() === preset.name.toLowerCase());
    if (preset.id === "blank" || taken) {
      // Ask for a name when it's blank, or when the site already has a page called that
      showDialog({
        message: taken ? `You already have a page called “${preset.name}”. What should this one be called?` : "Name the new page",
        input: name[preset.id] ?? (taken ? `${preset.name} 2` : "New page"), okLabel: "Add page",
        onOk: (value) => {
          setName({ ...name, [preset.id]: value });
          const { page, nodes } = buildPage(doc, preset, value);
          addBuiltPage(page, nodes);
        },
      });
      return;
    }
    const { page, nodes } = buildPage(doc, preset);
    addBuiltPage(page, nodes);
  };

  return (
    <div className="bs-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="bs-modal" role="dialog" aria-modal="true" aria-label="Add a page" onClick={(e) => e.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">Add a page</h2>
            <p className="bs-modal-sub">Whole pages in your colors and font, ready to fill in. Everything stays editable, and your menu and footer show on them too.</p>
          </div>
          <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        <AiPageBuilder />
        <div className="bs-template-grid">
          {previews.map(({ preset, doc: preview }) => (
            <CardButton key={preset.id} className="bs-template-card" label={preset.name} onClick={() => add(preset)}>
              <div className="bs-thumb bs-thumb-page" aria-hidden inert>
                {preset.id === "blank" ? (
                  <div className="bs-thumb-blank">＋</div>
                ) : (
                  <div className="bs-thumb-inner" style={{ width: PAGE_WIDTH, transform: `scale(${THUMB_WIDTH / PAGE_WIDTH})` }}>
                    <DesignRenderer doc={preview} editing />
                  </div>
                )}
              </div>
              <div className="bs-template-info">
                <strong>{preset.icon} {preset.name}</strong>
                <em>{preset.description}</em>
              </div>
            </CardButton>
          ))}
        </div>
      </div>
    </div>
  );
}
