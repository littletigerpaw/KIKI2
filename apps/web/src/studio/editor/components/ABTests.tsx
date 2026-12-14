import { useEffect, useState } from "react";
import { experimentFor, findParentId, pageOrComponent, updateExperiment, verdict, type DesignNode, type Experiment, type VariantStats } from "@kiki-studio/schema";
import { useEditor, useHost } from "../context";
import { Section, SelectField, TextField } from "./fields";

type Stats = Record<string, { a: VariantStats; b: VariantStats }>;
const ZERO: VariantStats = { views: 0, conversions: 0 };
const rate = (s: VariantStats) => (s.views ? `${((s.conversions / s.views) * 100).toFixed(1)}%` : "–");
const GOALS = [
  { value: "click" as const, label: "Clicks a button or link in it" },
  { value: "form" as const, label: "Sends a contact form" },
  { value: "page" as const, label: "Reaches a page" },
];

/** Live results from the host (refreshed every 30 seconds while shown). */
function useStats(on: boolean): { stats: Stats | null; error?: string } {
  const { abStats } = useHost();
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!on || !abStats) return;
    let live = true;
    const load = () => abStats().then((s) => live && (setStats(s), setError(undefined)), (e) => live && setError(e instanceof Error ? e.message : "Couldn't load results"));
    load();
    const t = setInterval(load, 30_000);
    return () => { live = false; clearInterval(t); };
  }, [on, abStats]);
  return { stats, error };
}

function Results({ e, stats }: { e: Experiment; stats: Stats | null }) {
  const { abStats } = useHost();
  if (!abStats) return <p className="bs-hint" style={{ margin: 0 }}>Results are counted on your live site once it's published.</p>;
  if (!stats) return <p className="bs-hint" style={{ margin: 0 }}>Loading results…</p>;
  const a = stats[e.id]?.a ?? ZERO, b = stats[e.id]?.b ?? ZERO;
  const v = verdict(a, b);
  return (
    <div className="bs-ab-results">
      <table>
        <thead><tr><th /><th>Visitors</th><th>Reached goal</th><th>Rate</th></tr></thead>
        <tbody>
          <tr className={v.winner === "a" ? "is-winner" : ""}><th>A</th><td>{a.views}</td><td>{a.conversions}</td><td>{rate(a)}</td></tr>
          <tr className={v.winner === "b" ? "is-winner" : ""}><th>B</th><td>{b.views}</td><td>{b.conversions}</td><td>{rate(b)}</td></tr>
        </tbody>
      </table>
      <p className="bs-ab-verdict">{v.winner ? "🏆 " : "⏳ "}{v.text}</p>
    </div>
  );
}

function Controls({ e, stats }: { e: Experiment; stats: Stats | null }) {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const abView = useEditor((s) => s.abView);
  const setAbView = useEditor((s) => s.setAbView);
  const endTest = useEditor((s) => s.endTest);
  const showDialog = useEditor((s) => s.showDialog);
  const shown = abView[e.id] ?? "a";
  const end = (keep: "a" | "b") => showDialog({
    message: `Keep ${keep.toUpperCase()} on the page and end this test? The other version is removed (undo with ⌘Z). Publish to make it live.`,
    okLabel: `Keep ${keep.toUpperCase()}`, onOk: () => endTest(e.id, keep),
  });
  return (
    <>
      <div className="bs-segmented" role="group" aria-label="Version to show and edit" style={{ alignSelf: "flex-start" }}>
        <button type="button" className={shown === "a" ? "is-active" : ""} onClick={() => setAbView(e.id, "a")}>Edit A</button>
        <button type="button" className={shown === "b" ? "is-active" : ""} onClick={() => setAbView(e.id, "b")}>Edit B</button>
      </div>
      <TextField label="Test name" value={e.name} onChange={(name) => commit((d) => updateExperiment(d, e.id, { name }), `exp-name:${e.id}`)} />
      <SelectField label="Counts as a win when a visitor…" value={e.goal} options={GOALS}
        onChange={(goal) => commit((d) => updateExperiment(d, e.id, { goal, goalPage: goal === "page" ? e.goalPage ?? doc.pages[1]?.path ?? "/" : undefined }))} />
      {e.goal === "page" && (
        <SelectField label="The page" value={e.goalPage ?? "/"} options={doc.pages.map((p) => ({ value: p.path, label: `${p.name} (${p.path})` }))}
          onChange={(goalPage) => commit((d) => updateExperiment(d, e.id, { goalPage }))} />
      )}
      <Results e={e} stats={stats} />
      <div className="bs-row" style={{ gap: 6 }}>
        <button type="button" className="bs-btn" onClick={() => end("a")}>Keep A</button>
        <button type="button" className="bs-btn" onClick={() => end("b")}>Keep B</button>
      </div>
    </>
  );
}

/** A block's A/B test: start one, or switch between A and B, set the goal, see results, keep the winner. */
export function TestSection({ node }: { node: DesignNode }) {
  const doc = useEditor((s) => s.doc);
  const startTest = useEditor((s) => s.startTest);
  const showDialog = useEditor((s) => s.showDialog);
  const e = experimentFor(doc, node.id);
  const { stats } = useStats(!!e);
  if (!e && (!findParentId(doc, node.id) || doc.pages.some((p) => p.rootId === node.id))) return null;
  return (
    <Section title="🧪 A/B test">
      {e ? <Controls e={e} stats={stats} /> : (
        <>
          <p className="bs-hint" style={{ marginTop: 0 }}>Not sure which headline, photo or offer works best? Make a B version: half your visitors see each, and KIKI counts which gets more clicks, messages or visits.</p>
          <button type="button" className="bs-btn" onClick={() => showDialog({ message: "Name this test (e.g. “Headline: friendly or bold?”)", input: "My A/B test", okLabel: "Start test", onOk: (name) => startTest(name) })}>
            🧪 Test a B version
          </button>
        </>
      )}
    </Section>
  );
}

/** 🧪 Every test on the site, with results. */
export function TestsPanel() {
  const open = useEditor((s) => s.testsOpen);
  const setOpen = useEditor((s) => s.setTestsOpen);
  const doc = useEditor((s) => s.doc);
  const setPage = useEditor((s) => s.setPage);
  const select = useEditor((s) => s.select);
  const endTest = useEditor((s) => s.endTest);
  const { stats, error } = useStats(open);
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && !document.querySelector(".bs-dialog") && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);
  if (!open) return null;
  const tests = doc.experiments ?? [];
  const pageOf = (e: Experiment) => {
    let id: string | null = e.nodeId;
    for (let i = 0; id && i < 200; i++) {
      const p = doc.pages.find((x) => x.rootId === id) ?? doc.components?.find((c) => c.rootId === id);
      if (p) return pageOrComponent(doc, p.id);
      id = findParentId(doc, id);
    }
    return undefined;
  };
  return (
    <div className="bs-modal-backdrop" onClick={() => setOpen(false)}>
      <div className="bs-modal bs-tests" role="dialog" aria-modal="true" aria-label="A/B tests" onClick={(ev) => ev.stopPropagation()}>
        <header className="bs-modal-head">
          <div>
            <h2 className="bs-modal-title">🧪 A/B tests</h2>
            <p className="bs-modal-sub">Each test shows half your visitors a B version of a block. Start one from any block's settings. Tests run on your live site after you publish.</p>
          </div>
          <button type="button" className="bs-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        <div className="bs-lang-body">
          {error && <p className="bs-upload-error">{error}</p>}
          {tests.length === 0 && <p className="bs-hint">No tests yet. Select a headline, button or section and choose 🧪 Test a B version.</p>}
          {tests.map((e) => {
            const page = pageOf(e);
            return (
              <article key={e.id} className="bs-test-card">
                <header>
                  <strong>{e.name}</strong>
                  <em>{page ? `on ${page.name}` : "its block was deleted"} · since {new Date(e.startedAt).toLocaleDateString()} · goal: {GOALS.find((g) => g.value === e.goal)?.label.toLowerCase()}</em>
                </header>
                {page ? <Results e={e} stats={stats} /> : null}
                <div className="bs-row" style={{ gap: 6 }}>
                  {page && <button type="button" className="bs-btn" onClick={() => { setPage(page.id); select(e.nodeId); setOpen(false); }}>Open it</button>}
                  {!page && <button type="button" className="bs-btn is-danger" onClick={() => endTest(e.id, "a")}>Remove test</button>}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
