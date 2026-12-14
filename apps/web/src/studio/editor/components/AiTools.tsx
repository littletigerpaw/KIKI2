import { useState } from "react";
import type { DesignDocument, DesignNode } from "@kiki-studio/schema";
import { useEditor, useHost, type AiRewrite } from "../context";

type TextNode = Extract<DesignNode, { type: "heading" | "text" | "button" }>;

const ACTIONS: { task: AiRewrite; label: string; only?: TextNode["type"][] }[] = [
  { task: "headline", label: "Headline ideas", only: ["heading"] },
  { task: "friendlier", label: "Friendlier" },
  { task: "shorter", label: "Shorter" },
  { task: "longer", label: "Longer", only: ["text"] },
  { task: "professional", label: "More professional" },
  { task: "fix", label: "Fix spelling" },
];

const textOf = (node: TextNode) => (node.type === "button" ? node.props.label : node.props.text);

/** ✨ AI writing for a heading, text or button: pick a change, then pick one of the versions it writes. */
export function AiText({ node }: { node: TextNode }) {
  const { ai } = useHost();
  const setProps = useEditor((s) => s.setProps);
  const [busy, setBusy] = useState<AiRewrite>();
  const [options, setOptions] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  if (!ai) return null;

  const run = async (task: AiRewrite) => {
    const text = textOf(node).trim();
    if (!text) return setError("Type a few words first (what it's about), then try again.");
    setBusy(task);
    setError(undefined);
    setOptions([]);
    try {
      const out = await ai.rewrite(task, text, node.type === "button" ? "This is a button label: keep it to 1 to 4 words." : undefined);
      if (!out.length) setError("No suggestions came back. Try again.");
      setOptions(out);
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI writing help isn't available right now");
    } finally {
      setBusy(undefined);
    }
  };
  const use = (text: string) => {
    setProps(node.id, node.type === "button" ? { label: text } : { text });
    setOptions([]);
  };

  return (
    <div className="bs-ai">
      <span className="bs-field-label">✨ AI writing help</span>
      <div className="bs-chips">
        {ACTIONS.filter((a) => !a.only || a.only.includes(node.type)).map((a) => (
          <button key={a.task} type="button" className="bs-chip" disabled={!!busy} onClick={() => void run(a.task)}>
            {busy === a.task ? "Writing…" : a.label}
          </button>
        ))}
      </div>
      {error && <p className="bs-upload-error">{error}</p>}
      {options.length > 0 && (
        <div className="bs-ai-options" role="list" aria-label="Suggestions">
          {options.map((o) => (
            <button key={o} type="button" role="listitem" onClick={() => use(o)} title="Use this">{o}</button>
          ))}
          <button type="button" className="bs-ai-dismiss" onClick={() => setOptions([])}>Keep mine</button>
        </div>
      )}
    </div>
  );
}

/** The words on a page (headings, text and buttons, in order), for writing its search title and description. */
export function pageText(doc: DesignDocument, rootId: string): string {
  const out: string[] = [];
  const walk = (id: string) => {
    const n = doc.nodes[id];
    if (!n) return;
    if (n.type === "heading" || n.type === "text") out.push(n.props.text);
    else if (n.type === "button") out.push(n.props.label);
    n.children.forEach(walk);
  };
  walk(rootId);
  return out.join("\n").slice(0, 8000);
}

/** ✨ Writes the page's search title and description. */
export function AiSeo({ pageId, onWrite }: { pageId: string; onWrite: (seo: { title: string; description: string }) => void }) {
  const { ai } = useHost();
  const doc = useEditor((s) => s.doc);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!ai) return null;
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page) return null;
  const run = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const seo = await ai.seo(`Page: ${page.name} (${page.path})\n\n${pageText(doc, page.rootId)}`);
      onWrite({ title: seo.title.slice(0, 70), description: seo.description.slice(0, 170) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI writing help isn't available right now");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className="bs-btn" disabled={busy} onClick={() => void run()}>{busy ? "Writing…" : "✨ Write these for me"}</button>
      {error && <p className="bs-upload-error">{error}</p>}
    </>
  );
}
