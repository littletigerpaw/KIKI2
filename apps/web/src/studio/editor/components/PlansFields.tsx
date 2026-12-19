/**
 * The Price plans block's settings: each plan (its name, price and how often, a line about it, what's included one
 * per line, its button and where it goes), in order, which one is picked out and its badge, and filled or outlined.
 */
import type { DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { LinkField } from "./LinkField";
import { CheckField, Field, SelectField } from "./fields";

type PlansNode = Extract<DesignNode, { type: "plans" }>;
type Plan = PlansNode["props"]["plans"][number];
const MAX = 4;

export function PlansFields({ node }: { node: PlansNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<PlansNode["props"]>) => setProps(node.id, patch);
  const setPlans = (plans: Plan[]) => set({ plans: plans.slice(0, MAX) });
  const change = (i: number, patch: Partial<Plan>) => setPlans(p.plans.map((pl, j) => (j === i ? { ...pl, ...patch } : pl)));
  const move = (i: number, by: number) => {
    const list = [...p.plans];
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    setPlans(list);
  };
  // Picking one out puts the others back to normal (one stands out best)
  const pick = (i: number) => setPlans(p.plans.map((pl, j) => ({ ...pl, featured: j === i && !pl.featured ? true : undefined })));
  const picked = p.plans.some((pl) => pl.featured);
  const bill = p.billing;
  const setBill = (patch: Partial<NonNullable<PlansNode["props"]["billing"]>>) => bill && set({ billing: { ...bill, ...patch } });
  return (
    <>
      <ol className="bs-plans-list">
        {p.plans.map((pl, i) => (
          <li key={i}>
            <div className="bs-steps-head">
              <input className="bs-input" value={pl.name} placeholder="Plan name" aria-label={`Plan ${i + 1}: name`}
                onChange={(e) => change(i, { name: e.target.value.slice(0, 60) })} />
              <button type="button" className="bs-icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move plan ${i + 1} earlier`} title="Earlier">←</button>
              <button type="button" className="bs-icon-btn" disabled={i === p.plans.length - 1} onClick={() => move(i, 1)} aria-label={`Move plan ${i + 1} later`} title="Later">→</button>
              <button type="button" className="bs-icon-btn" onClick={() => setPlans(p.plans.filter((_, j) => j !== i))} aria-label={`Remove plan ${i + 1}`} title="Remove">✕</button>
            </div>
            <div className="bs-row">
              <input className="bs-input" value={pl.price} placeholder="Price ($49, Free)" aria-label={`Plan ${i + 1}: price`}
                onChange={(e) => change(i, { price: e.target.value.slice(0, 30) })} />
              <input className="bs-input" value={pl.period ?? ""} placeholder="How often (/month)" aria-label={`Plan ${i + 1}: how often`}
                onChange={(e) => change(i, { period: e.target.value.slice(0, 40) || undefined })} />
            </div>
            {bill && (
              <div className="bs-row">
                <input className="bs-input" value={pl.yearly?.price ?? ""} placeholder="Yearly price ($490)" aria-label={`Plan ${i + 1}: yearly price`}
                  onChange={(e) => change(i, { yearly: e.target.value ? { price: e.target.value.slice(0, 30), period: pl.yearly?.period ?? "/year" } : undefined })} />
                <input className="bs-input" value={pl.yearly?.period ?? ""} placeholder="How often (/year)" aria-label={`Plan ${i + 1}: how often, yearly`} disabled={!pl.yearly}
                  onChange={(e) => pl.yearly && change(i, { yearly: { ...pl.yearly, period: e.target.value.slice(0, 40) || undefined } })} />
              </div>
            )}
            <input className="bs-input" value={pl.blurb ?? ""} placeholder="A line about it (optional)" aria-label={`Plan ${i + 1}: a line about it`}
              onChange={(e) => change(i, { blurb: e.target.value.slice(0, 300) || undefined })} />
            <Field label="What's included (one per line)">
              <textarea className="bs-input" rows={Math.min(8, Math.max(3, pl.features.length + 1))} value={pl.features.join("\n")}
                aria-label={`Plan ${i + 1}: what's included, one per line`}
                onChange={(e) => change(i, { features: e.target.value.split("\n").slice(0, 20).map((f) => f.slice(0, 160)) })} />
            </Field>
            <input className="bs-input" value={pl.button?.label ?? ""} placeholder="Button words (blank = no button)" aria-label={`Plan ${i + 1}: button words`}
              onChange={(e) => change(i, { button: e.target.value ? { label: e.target.value.slice(0, 60), href: pl.button?.href ?? "" } : undefined })} />
            {pl.button && <LinkField label="Button goes to" value={pl.button.href} onChange={(href) => change(i, { button: { ...pl.button!, href } })} />}
            <label className="bs-check">
              <input type="checkbox" checked={!!pl.featured} onChange={() => pick(i)} />
              <span>Pick this one out{p.badge.trim() ? ` ("${p.badge.trim()}")` : ""}</span>
            </label>
          </li>
        ))}
      </ol>
      {p.plans.length < MAX && (
        <button type="button" className="bs-btn"
          onClick={() => setPlans([...p.plans, { name: "", price: "", features: [], button: { label: "Choose", href: "" } }])}>＋ Add a plan</button>
      )}
      <div className="bs-row" style={{ marginTop: 10 }}>
        <Field label="Badge on the picked-out plan">
          <input className="bs-input" value={p.badge} placeholder="Most popular" maxLength={30} onChange={(e) => set({ badge: e.target.value.slice(0, 30) })} />
        </Field>
        <SelectField label="Look" value={p.look} onChange={(look) => set({ look })}
          options={[{ value: "cards", label: "Cards (picked one filled)" }, { value: "outline", label: "Outlined" }]} />
      </div>
      <CheckField label="Monthly / Yearly switch above the plans" checked={!!bill}
        onChange={(on) => set({ billing: on ? { month: "Monthly", year: "Yearly", save: "Save 20%", start: "month" } : undefined })} />
      {bill && (
        <>
          <div className="bs-row">
            <Field label="Switch: first side"><input className="bs-input" value={bill.month} maxLength={30} onChange={(e) => setBill({ month: e.target.value.slice(0, 30) })} /></Field>
            <Field label="Switch: second side"><input className="bs-input" value={bill.year} maxLength={30} onChange={(e) => setBill({ year: e.target.value.slice(0, 30) })} /></Field>
          </div>
          <div className="bs-row">
            <Field label="Note by the second side"><input className="bs-input" value={bill.save ?? ""} placeholder="Save 20%" maxLength={40} onChange={(e) => setBill({ save: e.target.value.slice(0, 40) || undefined })} /></Field>
            <SelectField label="Shows first" value={bill.start} onChange={(start) => setBill({ start })}
              options={[{ value: "month", label: bill.month || "First side" }, { value: "year", label: bill.year || "Second side" }]} />
          </div>
          <p className="bs-hint">Type each plan's yearly price in its box above. Visitors flip the switch to see the other prices (try it in Preview). While editing, the page shows the side chosen in Shows first.</p>
        </>
      )}
      {!picked && p.plans.length > 1 && <p className="bs-hint">Tip: pick one plan out. It helps visitors choose.</p>}
      <p className="bs-hint">Up to 4 side by side; on phones they go one under another. Prices show exactly as you type them.</p>
    </>
  );
}
