/**
 * The Share block's settings: the words before it, which ways to share (in order), and the look (like Social links).
 */
import { SHARE_TARGETS, type DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { SelectField, TextField } from "./fields";

type ShareNode = Extract<DesignNode, { type: "share" }>;
type Target = (typeof SHARE_TARGETS)[number];
const NAMES: Record<Target, string> = {
  native: "The phone's Share menu", whatsapp: "WhatsApp", facebook: "Facebook", x: "X (Twitter)", linkedin: "LinkedIn", pinterest: "Pinterest", email: "Email", copy: "Copy the link",
};

export function ShareFields({ node }: { node: ShareNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<ShareNode["props"]>) => setProps(node.id, patch);
  const toggle = (t: Target, on: boolean) => {
    const next = on ? SHARE_TARGETS.filter((x) => x === t || p.targets.includes(x)) : p.targets.filter((x) => x !== t);
    if (next.length) set({ targets: next });
  };
  return (
    <>
      <TextField label="Words before the buttons (blank = none)" value={p.label} onChange={(label) => set({ label: label.slice(0, 40) })} />
      <fieldset className="bs-checks">
        <legend className="bs-field-label">Ways to share</legend>
        {SHARE_TARGETS.map((t) => (
          <label key={t} className="bs-check">
            <input type="checkbox" checked={p.targets.includes(t)} disabled={p.targets.length === 1 && p.targets.includes(t)} onChange={(e) => toggle(t, e.target.checked)} />
            {NAMES[t]}
          </label>
        ))}
      </fieldset>
      <div className="bs-row">
        <SelectField label="Colors" value={p.look} onChange={(look) => set({ look })}
          options={[{ value: "brand", label: "Each network's own" }, { value: "mono", label: "The site's color" }, { value: "outline", label: "Outlined" }]} />
        <SelectField label="Shape" value={p.shape} onChange={(shape) => set({ shape })}
          options={[{ value: "circle", label: "Round icons" }, { value: "pill", label: "With names" }]} />
      </div>
      <p className="bs-hint">Each button opens that network's own share page with this page's address, so nothing tracks your visitors. The phone's Share menu only shows on phones and browsers that have one.</p>
    </>
  );
}
