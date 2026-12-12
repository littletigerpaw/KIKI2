import { useState } from "react";
import { FONT_OPTIONS, isRootNode, type DesignNode, type MobileStyle, type PluginNode, type Style } from "@kiki-studio/schema";
import { useEditor, useHost } from "../context";
import { nodeLabel } from "./Palette";
import { CheckField, ColorField, NumberField, Section, SelectField, TextField } from "./fields";


/** Right panel: edits the selected block, or the page/project when nothing is selected. */
export function Inspector() {
  const doc = useEditor((s) => s.doc);
  const selectedId = useEditor((s) => s.selectedId);
  const node = selectedId ? doc.nodes[selectedId] : undefined;
  return node ? <NodeInspector node={node} /> : <ProjectInspector />;
}

function NodeInspector({ node }: { node: DesignNode }) {
  const doc = useEditor((s) => s.doc);
  const setProps = useEditor((s) => s.setProps);
  const setStyle = useEditor((s) => s.setStyle);
  const deleteSelected = useEditor((s) => s.deleteSelected);
  const duplicateSelected = useEditor((s) => s.duplicateSelected);
  const nudgeSelected = useEditor((s) => s.nudgeSelected);
  const { plugins } = useHost();

  const root = isRootNode(doc, node.id);
  const style = (patch: Partial<Style>) => setStyle(node.id, patch);
  const props = (patch: Record<string, unknown>) => setProps(node.id, patch);
  const hasText = node.type === "heading" || node.type === "text" || node.type === "button";

  return (
    <div className="bs-inspector">
      <div className="bs-inspector-head">
        <strong>{root ? "Page body" : nodeLabel(node, plugins)}</strong>
        {!root && (
          <div className="bs-actions">
            <button type="button" title="Move up" onClick={() => nudgeSelected(-1)}>↑</button>
            <button type="button" title="Move down" onClick={() => nudgeSelected(1)}>↓</button>
            <button type="button" title="Duplicate (⌘D)" onClick={duplicateSelected}>⧉</button>
            <button type="button" title="Delete (⌫)" className="is-danger" onClick={deleteSelected}>✕</button>
          </div>
        )}
      </div>

      <Section title="Content">
        {node.type === "plugin" && <PluginFields node={node} />}
        {node.type === "heading" && (
          <>
            <TextField label="Text" value={node.props.text} onChange={(text) => props({ text })} />
            <SelectField
              label="Level"
              value={node.props.level}
              options={[
                { value: 1, label: "H1 · Title" },
                { value: 2, label: "H2 · Section" },
                { value: 3, label: "H3 · Small" },
              ]}
              onChange={(level) => props({ level })}
            />
          </>
        )}
        {node.type === "text" && (
          <TextField label="Text" multiline value={node.props.text} onChange={(text) => props({ text })} />
        )}
        {(node.type === "text" || node.type === "heading" || node.type === "button") && (
          <p className="bs-hint">Tip: double-click the text on the page to edit it right there.</p>
        )}
        {node.type === "button" && (
          <>
            <TextField label="Label" value={node.props.label} onChange={(label) => props({ label })} />
            <TextField label="Link (URL, or #/page-path)" value={node.props.href} onChange={(href) => props({ href })} />
            <div className="bs-chips">
              {doc.pages.map((p) => (
                <button key={p.id} type="button" className="bs-chip" onClick={() => props({ href: `#${p.path}` })}>
                  → {p.name}
                </button>
              ))}
            </div>
          </>
        )}
        {node.type === "image" && (
          <>
            <ImageUpload src={node.props.src} onChange={(src) => props({ src })} />
            <TextField label="Image URL" value={node.props.src} onChange={(src) => props({ src })} />
            <TextField label="Alt text (for accessibility)" value={node.props.alt} onChange={(alt) => props({ alt })} />
          </>
        )}
        {node.type === "container" && (
          <>
            <SelectField
              label="Layout"
              value={node.props.direction}
              options={[
                { value: "column", label: "Stack (vertical)" },
                { value: "row", label: "Row (horizontal)" },
              ]}
              onChange={(direction) => props({ direction })}
            />
            <NumberField label="Gap (px)" min={0} value={node.props.gap} onChange={(gap) => props({ gap: gap ?? 0 })} />
            <div className="bs-row">
              <SelectField
                label="Align items"
                allowDefault
                value={node.props.align}
                options={[
                  { value: "start", label: "Start" },
                  { value: "center", label: "Center" },
                  { value: "end", label: "End" },
                  { value: "stretch", label: "Stretch" },
                ]}
                onChange={(align) => props({ align })}
              />
              <SelectField
                label="Distribute"
                allowDefault
                value={node.props.justify}
                options={[
                  { value: "start", label: "Start" },
                  { value: "center", label: "Center" },
                  { value: "end", label: "End" },
                  { value: "between", label: "Space between" },
                ]}
                onChange={(justify) => props({ justify })}
              />
            </div>
            {node.props.direction === "row" && (
              <CheckField label="Wrap on small screens" checked={!!node.props.wrap} onChange={(wrap) => props({ wrap })} />
            )}
          </>
        )}
      </Section>

      <Section title="Style">
        {hasText && (
          <>
            <ColorField label="Text color" value={node.style.color} onChange={(color) => style({ color })} />
            <div className="bs-row">
              <NumberField label="Font size" min={8} value={node.style.fontSize} onChange={(fontSize) => style({ fontSize })} />
              <SelectField
                label="Weight"
                allowDefault
                value={node.style.fontWeight}
                options={[
                  { value: 400, label: "Regular" },
                  { value: 600, label: "Semibold" },
                  { value: 800, label: "Bold" },
                ]}
                onChange={(fontWeight) => style({ fontWeight })}
              />
            </div>
            <NumberField label="Line height" min={0.8} max={3} step={0.05} value={node.style.lineHeight} onChange={(lineHeight) => style({ lineHeight })} />
            <SelectField
              label="Align"
              allowDefault
              value={node.style.textAlign}
              options={[
                { value: "left", label: "Left" },
                { value: "center", label: "Center" },
                { value: "right", label: "Right" },
                { value: "justify", label: "Justify" },
              ]}
              onChange={(textAlign) => style({ textAlign })}
            />
          </>
        )}
        <ColorField label="Background" value={node.style.backgroundColor} onChange={(backgroundColor) => style({ backgroundColor })} />
        <NumberField label="Padding (all sides)" min={0} value={node.style.padding} onChange={(padding) => style({ padding })} />
        <div className="bs-row">
          <NumberField label="Padding left/right" min={0} value={node.style.paddingX} onChange={(paddingX) => style({ paddingX })} />
          <NumberField label="Padding top/bottom" min={0} value={node.style.paddingY} onChange={(paddingY) => style({ paddingY })} />
        </div>
        <div className="bs-row">
          <NumberField label="Corner radius" min={0} value={node.style.borderRadius} onChange={(borderRadius) => style({ borderRadius })} />
          <NumberField label="Border width" min={0} value={node.style.borderWidth} onChange={(borderWidth) => style({ borderWidth })} />
        </div>
        {!!node.style.borderWidth && (
          <ColorField label="Border color" value={node.style.borderColor} onChange={(borderColor) => style({ borderColor })} />
        )}
      </Section>

      <PhoneSection node={node} root={root} hasText={hasText} />

      <Section title="Size">
        <div className="bs-row">
          <NumberField label="Max width" min={0} value={node.style.maxWidth} onChange={(maxWidth) => style({ maxWidth })} />
          <NumberField label="Min width" min={0} value={node.style.minWidth} onChange={(minWidth) => style({ minWidth })} />
        </div>
        <div className="bs-row">
          <NumberField label="Height" min={0} value={node.style.height} onChange={(height) => style({ height })} />
          <NumberField label="Min height" min={0} value={node.style.minHeight} onChange={(minHeight) => style({ minHeight })} />
        </div>
        <NumberField
          label="Share of row (1 = equal columns)"
          min={0}
          step={0.5}
          value={node.style.flex}
          onChange={(flex) => style({ flex })}
        />
      </Section>
    </div>
  );
}

function ProjectInspector() {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const commit = useEditor((s) => s.commit);
  const removePage = useEditor((s) => s.removePage);
  const showDialog = useEditor((s) => s.showDialog);
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0]!;

  const updatePage = (patch: { name?: string; path?: string }) =>
    commit((d) => ({ ...d, pages: d.pages.map((p) => (p.id === page.id ? { ...p, ...patch } : p)) }), `page:${page.id}:${Object.keys(patch).join()}`);

  return (
    <div className="bs-inspector">
      <div className="bs-inspector-head">
        <strong>Project</strong>
      </div>

      <Section title="This page">
        <TextField label="Page name" value={page.name} onChange={(name) => updatePage({ name })} />
        <TextField
          label="Path"
          value={page.path}
          onChange={(path) => updatePage({ path: "/" + path.replace(/^\/+/, "").replace(/\s+/g, "-") })}
        />
        {doc.pages.length > 1 && (
          <button
            type="button"
            className="bs-btn is-danger"
            onClick={() => showDialog({ message: `Delete the page "${page.name}"? You can undo with ⌘Z.`, okLabel: "Delete page", danger: true, onOk: () => removePage(page.id) })}
          >
            Delete page
          </button>
        )}
      </Section>

      <Section title="Theme">
        <ColorField
          label="Brand color (buttons)"
          value={doc.theme.primaryColor}
          onChange={(primaryColor) =>
            commit((d) => ({ ...d, theme: { ...d.theme, primaryColor: primaryColor ?? "#4f6bff" } }), "theme:color")
          }
        />
        <SelectField
          label="Font"
          value={doc.theme.fontFamily}
          options={
            FONT_OPTIONS.some((f) => f.value === doc.theme.fontFamily)
              ? FONT_OPTIONS
              : [...FONT_OPTIONS, { value: doc.theme.fontFamily, label: "Custom" }]
          }
          onChange={(fontFamily) => commit((d) => ({ ...d, theme: { ...d.theme, fontFamily } }))}
        />
      </Section>

      <Section title="Publish to">
        {(["web", "desktop", "mobile"] as const).map((target) => (
          <CheckField
            key={target}
            label={{ web: "Private webpage", desktop: "Desktop app", mobile: "Mobile app" }[target]}
            checked={doc.targets[target]}
            onChange={(on) => commit((d) => ({ ...d, targets: { ...d.targets, [target]: on } }))}
          />
        ))}
      </Section>

      <p className="bs-hint">Select a block on the canvas to edit it.</p>
    </div>
  );
}


/** A plugin block's settings, as the host app describes them. */
function PluginFields({ node }: { node: PluginNode }) {
  const setProps = useEditor((s) => s.setProps);
  const { plugins } = useHost();
  const def = plugins?.find((p) => p.kind === node.props.kind);
  if (!def) return <p className="bs-hint">This block comes from another app, so its settings can't be changed here.</p>;
  const settings = node.props.settings;
  const set = (key: string, value: string | number | boolean) => setProps(node.id, { settings: { ...settings, [key]: value } });
  return (
    <>
      {def.description && <p className="bs-hint">{def.description}</p>}
      {def.fields.map((f) => {
        const value = settings[f.key] ?? def.defaults[f.key];
        switch (f.type) {
          case "text":
            return <TextField key={f.key} label={f.label} value={String(value ?? "")} onChange={(v) => set(f.key, v)} />;
          case "number":
            return (
              <NumberField key={f.key} label={f.label} min={f.min} max={f.max} value={typeof value === "number" ? value : undefined}
                onChange={(v) => set(f.key, v ?? Number(def.defaults[f.key] ?? 0))} />
            );
          case "toggle":
            return <CheckField key={f.key} label={f.label} checked={!!value} onChange={(v) => set(f.key, v)} />;
          case "select":
            return (
              <SelectField key={f.key} label={f.label} value={String(value ?? "")} options={f.options ?? []} onChange={(v) => set(f.key, v)} />
            );
        }
      })}
    </>
  );
}


/** Pick a photo from the computer; the host app stores it (only shown when the host can upload). */
function ImageUpload({ src, onChange }: { src: string; onChange: (src: string) => void }) {
  const { onUploadImage } = useHost();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!onUploadImage) return null;
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      onChange(await onUploadImage(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that image");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bs-upload">
      {src && <img src={src} alt="" className="bs-upload-preview" />}
      <label className={`bs-btn is-primary bs-upload-btn${busy ? " is-busy" : ""}`}>
        {busy ? "Uploading…" : src ? "Replace image" : "Upload image"}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden disabled={busy}
          onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {error && <p className="bs-upload-error">{error}</p>}
    </div>
  );
}


/** Phones: hide, stack rows, and phone-only text size / spacing / alignment. */
function PhoneSection({ node, root, hasText }: { node: DesignNode; root: boolean; hasText: boolean }) {
  const setStyle = useEditor((s) => s.setStyle);
  const setProps = useEditor((s) => s.setProps);
  const m = node.style.mobile ?? {};
  const mobile = (patch: Partial<MobileStyle>) => {
    const next: Record<string, unknown> = { ...m, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    setStyle(node.id, { mobile: Object.keys(next).length ? (next as MobileStyle) : undefined });
  };
  const row = node.type === "container" && node.props.direction === "row";
  return (
    <Section title="Phones">
      <p className="bs-hint" style={{ marginTop: 0 }}>Big text and spacing shrink on phones by themselves. Check with the phone button at the top.</p>
      {!root && (
        <div className="bs-row">
          <CheckField label="Hide on phones" checked={!!node.style.hideOnMobile} onChange={(v) => setStyle(node.id, { hideOnMobile: v || undefined, ...(v ? { hideOnDesktop: undefined } : {}) })} />
          <CheckField label="Hide on computers" checked={!!node.style.hideOnDesktop} onChange={(v) => setStyle(node.id, { hideOnDesktop: v || undefined, ...(v ? { hideOnMobile: undefined } : {}) })} />
        </div>
      )}
      {row && node.type === "container" && (
        <CheckField label="Stack items on phones" checked={!!node.props.stackOnMobile} onChange={(v) => setProps(node.id, { stackOnMobile: v || undefined })} />
      )}
      {hasText && (
        <div className="bs-row">
          <NumberField label="Text size on phones" min={8} value={m.fontSize} onChange={(fontSize) => mobile({ fontSize })} />
          <SelectField label="Align on phones" allowDefault value={m.textAlign}
            options={[{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }]}
            onChange={(textAlign) => mobile({ textAlign })} />
        </div>
      )}
      <div className="bs-row">
        <NumberField label="Padding top/bottom" min={0} value={m.paddingY} onChange={(paddingY) => mobile({ paddingY })} />
        <NumberField label="Padding left/right" min={0} value={m.paddingX} onChange={(paddingX) => mobile({ paddingX })} />
      </div>
      {node.type === "container" && <NumberField label="Gap on phones" min={0} value={m.gap} onChange={(gap) => mobile({ gap })} />}
      {node.type === "image" && <NumberField label="Height on phones" min={0} value={m.height} onChange={(height) => mobile({ height })} />}
    </Section>
  );
}
