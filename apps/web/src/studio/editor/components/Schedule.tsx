import { useState } from "react";
import { WEEKDAYS, clockIn, describeSchedule, hasSchedule, localTimeZone, scheduleIdeas, scheduleState, type DesignNode, type Schedule } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { Section } from "./fields";

const STATE_WORDS = {
  showing: { icon: "🟢", text: "Showing on the site now" },
  "hidden-now": { icon: "🌙", text: "Hidden right now (it's outside its days or hours)" },
  later: { icon: "⏳", text: "Not started yet" },
  ended: { icon: "⛔", text: "Ended: visitors no longer see it" },
} as const;

/** Schedule: show a block only between dates, on some days, and/or between times (in the business's time zone). */
export function ScheduleSection({ node }: { node: DesignNode }) {
  const setStyle = useEditor((s) => s.setStyle);
  const show = node.style.show;
  const on = hasSchedule(show);
  const [open, setOpen] = useState(on);
  const tz = show?.tz || localTimeZone();
  const today = clockIn(tz, new Date()).date;

  const set = (patch: Partial<Schedule>) => {
    const next: Schedule = { ...show, tz, ...patch };
    for (const k of Object.keys(next) as (keyof Schedule)[]) {
      const v = next[k];
      if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) delete next[k];
    }
    setStyle(node.id, { show: hasSchedule(next) ? next : undefined });
  };
  const toggleDay = (d: number) => {
    const days = show?.days ?? [];
    set({ days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort() });
  };
  const state = on ? STATE_WORDS[scheduleState(show)] : null;

  return (
    <Section title="Schedule">
      {!open && !on ? (
        <>
          <p className="bs-hint" style={{ marginTop: 0 }}>Show this only on certain dates, days or hours: holiday hours, a weekend special, happy hour. It switches by itself; no need to publish again.</p>
          <button type="button" className="bs-btn" onClick={() => setOpen(true)}>🕒 Add a schedule</button>
        </>
      ) : (
        <>
          {state && (
            <p className="bs-schedule-state"><span aria-hidden>{state.icon}</span> {state.text}<br /><small>{describeSchedule(show!)}</small></p>
          )}
          <div className="bs-chips" style={{ marginTop: 0 }}>
            {scheduleIdeas(today, tz).map((idea) => (
              <button key={idea.label} type="button" className="bs-chip" onClick={() => setStyle(node.id, { show: idea.show })}>{idea.label}</button>
            ))}
          </div>
          <div className="bs-row">
            <label className="bs-field"><span className="bs-field-label">From (date)</span>
              <input type="date" className="bs-input" value={show?.from ?? ""} onChange={(e) => set({ from: e.target.value || undefined })} />
            </label>
            <label className="bs-field"><span className="bs-field-label">Until (date)</span>
              <input type="date" className="bs-input" value={show?.until ?? ""} min={show?.from} onChange={(e) => set({ until: e.target.value || undefined })} />
            </label>
          </div>
          <span className="bs-field-label">Days (none = every day)</span>
          <div className="bs-segmented bs-days" role="group" aria-label="Days of the week">
            {WEEKDAYS.map((d, i) => (
              <button key={d} type="button" aria-pressed={!!show?.days?.includes(i)} className={show?.days?.includes(i) ? "is-active" : ""} onClick={() => toggleDay(i)}>{d.slice(0, 2)}</button>
            ))}
          </div>
          <div className="bs-row">
            <label className="bs-field"><span className="bs-field-label">From (time)</span>
              <input type="time" className="bs-input" value={show?.start ?? ""} onChange={(e) => set({ start: e.target.value || undefined, ...(e.target.value && !show?.end ? { end: "23:59" } : {}) })} />
            </label>
            <label className="bs-field"><span className="bs-field-label">Until (time)</span>
              <input type="time" className="bs-input" value={show?.end ?? ""} onChange={(e) => set({ end: e.target.value || undefined, ...(e.target.value && !show?.start ? { start: "00:00" } : {}) })} />
            </label>
          </div>
          <p className="bs-hint">Times are in {tz.replace(/_/g, " ")}. A time window that ends before it starts runs past midnight. In Preview and on the site, the block only shows when it's time; you always see it here.</p>
          {on && <button type="button" className="bs-btn is-danger" onClick={() => { setStyle(node.id, { show: undefined }); setOpen(false); }}>Remove schedule (always show)</button>}
        </>
      )}
    </Section>
  );
}
