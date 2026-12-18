/**
 * Project → Quick contact buttons: up to 4 round buttons in a bottom corner of every page (call, WhatsApp, text,
 * email, a page or website such as booking, back to the top), which side, phones only or everywhere, icon only or
 * with words. Each button says right here if its number or address won't work.
 */
import { CONTACT_KINDS, CONTACT_WORDS, contactProblem, languageName, setTranslations, type ContactButton, type DesignDocument } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { CheckField, Field, Section, SelectField } from "./fields";

type Settings = NonNullable<DesignDocument["theme"]["contactButtons"]>;

const KIND: Record<ContactButton["kind"], { icon: string; name: string; asks?: string; hint?: string }> = {
  call: { icon: "📞", name: "Call", asks: "Phone number", hint: "+1 555 123 4567" },
  whatsapp: { icon: "💬", name: "WhatsApp", asks: "WhatsApp number, with the country code", hint: "+1 555 123 4567" },
  text: { icon: "✉️", name: "Text message", asks: "Phone number", hint: "+1 555 123 4567" },
  email: { icon: "📧", name: "Email", asks: "Email address", hint: "hello@yourbusiness.com" },
  link: { icon: "📅", name: "A page or website (like booking)" },
  top: { icon: "↑", name: "Back to top" },
};

/** A drop-down that starts on "Choose…". */
function Pick({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <select className="bs-input" value={value} onChange={(e) => e.target.value && onChange(e.target.value)}>
        <option value="">Choose…</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );
}

export function ContactButtonsSection() {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const lang = useEditor((s) => s.lang);
  const c = doc.theme.contactButtons;
  const save = (next: Settings | undefined, key?: string) =>
    commit((d) => ({ ...d, theme: { ...d.theme, contactButtons: next && next.buttons.length ? next : undefined } }), key);
  const settings: Settings = c ?? { buttons: [], side: "right", show: "all", look: "round" };
  const setButtons = (buttons: ContactButton[], key?: string) => save({ ...settings, buttons }, key);
  const change = (i: number, patch: Partial<ContactButton>, key?: string) => setButtons(settings.buttons.map((b, j) => (j === i ? { ...b, ...patch } : b)), key);
  const unused = CONTACT_KINDS.filter((k) => !settings.buttons.some((b) => b.kind === k));
  const pageLinks = doc.pages.filter((p) => !p.collection).map((p) => ({ value: `#${p.path}`, label: `📄 ${p.name}` }));

  // In another language only the words change (they're that language's translations)
  if (lang && c?.buttons.length) {
    const site = doc.translations?.[lang]?.site ?? {};
    return (
      <Section title="Quick contact buttons">
        <p className="bs-hint" style={{ marginTop: 0 }}>You're editing {languageName(lang)}: only the buttons' words change here. Switch to the main language (🌐) to add buttons or change numbers.</p>
        {c.buttons.map((b) => (
          <Field key={b.kind} label={`${KIND[b.kind].icon} ${KIND[b.kind].name}`}>
            <input className="bs-input" value={site[`contact.${b.kind}`] ?? ""} placeholder={b.label?.trim() || CONTACT_WORDS[b.kind]} maxLength={40}
              aria-label={`${KIND[b.kind].name} words in ${languageName(lang)}`}
              onChange={(e) => commit((d) => setTranslations(d, lang, [{ site: true, key: `contact.${b.kind}`, text: e.target.value.slice(0, 40) }]), `contact:${lang}:${b.kind}`)} />
          </Field>
        ))}
      </Section>
    );
  }
  return (
    <Section title="Quick contact buttons">
      <p className="bs-hint" style={{ marginTop: 0 }}>Round buttons that stay in a corner of every page, so visitors can call, message or book in one tap.</p>
      {settings.buttons.map((b, i) => {
        const k = KIND[b.kind];
        const problem = contactProblem(b);
        const pageValue = pageLinks.some((p) => p.value === b.value) ? b.value : b.value ? "web" : "";
        return (
          <div key={b.kind} className="bs-contact-btn">
            <div className="bs-contact-head">
              <strong><span aria-hidden>{k.icon}</span> {k.name}</strong>
              <button type="button" className="bs-icon-btn" disabled={i === 0} aria-label={`Move ${k.name} up`} title="Up"
                onClick={() => { const l = [...settings.buttons]; [l[i - 1], l[i]] = [l[i]!, l[i - 1]!]; setButtons(l); }}>↑</button>
              <button type="button" className="bs-icon-btn" aria-label={`Remove ${k.name}`} title="Remove"
                onClick={() => setButtons(settings.buttons.filter((_, j) => j !== i))}>✕</button>
            </div>
            {k.asks && (
              <Field label={k.asks}>
                <input className="bs-input" value={b.value} placeholder={k.hint} inputMode={b.kind === "email" ? "email" : "tel"}
                  aria-invalid={(!!b.value && !!problem) || undefined} onChange={(e) => change(i, { value: e.target.value.slice(0, 500) }, `contact:${b.kind}`)} />
              </Field>
            )}
            {b.kind === "link" && (
              <>
                <Pick label="Goes to" value={pageValue} options={[...pageLinks, { value: "web", label: "🌐 A web address…" }]}
                  onChange={(v) => change(i, { value: v === "web" ? "https://" : v })} />
                {pageValue === "web" && (
                  <Field label="Web address">
                    <input className="bs-input" value={b.value} placeholder="https://" onChange={(e) => change(i, { value: e.target.value.trim().slice(0, 500) }, "contact:link")} />
                  </Field>
                )}
              </>
            )}
            <Field label="Words (for screen readers, and shown with words on)">
              <input className="bs-input" value={b.label ?? ""} placeholder={CONTACT_WORDS[b.kind]} maxLength={40}
                onChange={(e) => change(i, { label: e.target.value.slice(0, 40) || undefined }, `contact:${b.kind}:label`)} />
            </Field>
            {problem && (b.value || b.kind === "link") && <p className="bs-hint bs-warn">{problem}.</p>}
          </div>
        );
      })}
      {settings.buttons.length < 4 && unused.length > 0 && (
        <Pick label={settings.buttons.length ? "Add another button" : "Add a button"} value=""
          options={unused.map((kind) => ({ value: kind, label: `${KIND[kind].icon} ${KIND[kind].name}` }))}
          onChange={(v) => { const kind = v as ContactButton["kind"]; setButtons([...settings.buttons, { kind, value: kind === "link" ? (pageLinks[1]?.value ?? "") : "" }]); }} />
      )}
      {settings.buttons.length > 0 && (
        <>
          <div className="bs-row">
            <SelectField label="Corner" value={settings.side} onChange={(side) => save({ ...settings, side })}
              options={[{ value: "right", label: "Bottom right" }, { value: "left", label: "Bottom left" }]} />
            <SelectField label="Show on" value={settings.show} onChange={(show) => save({ ...settings, show })}
              options={[{ value: "all", label: "Every screen" }, { value: "phones", label: "Phones only" }]} />
          </div>
          <CheckField label="Show the words next to the icon" checked={settings.look === "words"} onChange={(on) => save({ ...settings, look: on ? "words" : "round" })} />
          <p className="bs-hint">They show in the corner of the canvas and in Preview. On your site they stay put while visitors scroll.</p>
        </>
      )}
    </Section>
  );
}
