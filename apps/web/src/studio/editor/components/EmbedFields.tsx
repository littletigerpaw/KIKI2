import { planEmbed, type DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { NumberField, TextField } from "./fields";

type EmbedNode = Extract<DesignNode, { type: "embed" }>;

const EXAMPLES = [
  ["Calendly booking", "https://calendly.com/your-name/30min", 700],
  ["Google Form", "https://docs.google.com/forms/d/e/…/viewform", 900],
  ["Spotify playlist", "https://open.spotify.com/playlist/…", 380],
  ["Typeform", "https://form.typeform.com/to/…", 560],
] as const;

/** An embed: paste a link or code; it shows what it found (a known service, a web page, or sealed-off code). */
export function EmbedFields({ node }: { node: EmbedNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const plan = planEmbed(p.code);
  return (
    <>
      <TextField label="Paste a link or embed code" multiline value={p.code} onChange={(code) => setProps(node.id, { code })} />
      <p className={`bs-embed-kind is-${plan.kind}`}>
        {plan.kind === "frame" ? `✓ ${plan.provider}` : plan.kind === "code" ? "✓ Custom code: runs sealed off, so it can't touch your site or visitors' data" : plan.provider}
      </p>
      {!p.code.trim() && (
        <div className="bs-chips">
          {EXAMPLES.map(([label, , height]) => (
            <button key={label} type="button" className="bs-chip" title="Fills in a sample to show how it works: paste your own link"
              onClick={() => setProps(node.id, { title: label, height })}>{label}</button>
          ))}
        </div>
      )}
      <TextField label="What it is (for screen readers)" value={p.title} onChange={(title) => setProps(node.id, { title })} />
      <NumberField label="Height (px)" min={80} max={3000} step={20} value={p.height} onChange={(height) => setProps(node.id, { height: Math.max(80, Math.min(3000, height ?? 480)) })} />
      <p className="bs-hint" style={{ marginTop: 0 }}>Works with booking calendars, forms, playlists, maps and more: paste the link from the service's “Share” or “Embed” option. It shows live in Preview.</p>
    </>
  );
}
