import { useState } from "react";
import { SYNTH_JS, safeUrl } from "@kiki-studio/renderer";
import { conditionSources, formSteps, tidyFormFields, triggerAnswers, sectionAnchors, TEXT_STYLE_KEYS, TEXT_STYLE_LABELS, changePath, copyFragment, expandCopies, findParentId, hasOwnTextSettings, pageOrComponent, resetToTextStyle, type TextStyleKey } from "@kiki-studio/schema";
import { ComponentInspector, CopyFields } from "./ComponentsPanel";
import { PageTranslation } from "./Languages";
import { TestSection } from "./ABTests";
import { ScheduleSection } from "./Schedule";
import { SectionLayerFields } from "./SectionLayers";
import { MultiInspector, UngroupButton } from "./MultiSelect";
import { TableFields } from "./TableFields";
import { CompareFields } from "./CompareFields";
import { StatFields } from "./StatFields";
import { ListFields } from "./ListFields";
import { TickerFields } from "./TickerFields";
import { GalleryFields } from "./GalleryFields";
import { QuoteFields } from "./QuoteFields";
import { LogosFields } from "./LogosFields";
import { StepsFields } from "./StepsFields";
import { PlansFields } from "./PlansFields";
import { TocFields } from "./TocFields";
import { ShareFields } from "./ShareFields";
import { IconFields } from "./IconFields";
import { IconPicker } from "./IconPicker";
import { SendToPage } from "./SendToPage";
import { VideoFields } from "./VideoFields";
import { PatternPicker } from "./PatternPicker";
import { StyleClipBar } from "./StyleClip";
import { PageLockFields } from "./PageLock";
import { PrivacySection, RedirectsSection } from "./Redirects";
import { ContactButtonsSection } from "./ContactButtonsSection";
import { AnchorField, LinkField } from "./LinkField";
import { EmbedFields } from "./EmbedFields";
import { SearchPreview } from "./SearchPreview";
import { BindField, CollectionFields } from "./CollectionFields";
import { newLocal, saveLocal } from "../saved";
import { AiSeo, AiText } from "./AiTools";
import { FontField } from "./FontField";
import { CountdownFields, FaqFields, SlideshowFields } from "./WidgetFields";
import { FocusPicker, ImageFields, ImageUpload } from "./ImageFields";
import { ANIMATIONS, HOVER_EFFECTS, TEXT_EFFECTS, FORM_FIELD_TYPES, SOCIAL_NETWORKS, SOUNDS, createId, type FormField, type FormNode, type Music, type Sound, type Sounds, type SocialNode, isRootNode, type Animation, type ButtonNode, type ContainerNode, type DesignNode, type MenuItem, type MenuNode, type MobileStyle, type PluginNode, type Popup, type Style } from "@kiki-studio/schema";
import { useEditor, useHost, useViewDoc } from "../context";
import { nodeLabel } from "./Palette";
import { CheckField, ColorField, Field, NumberField, Section, SelectField, TextField } from "./fields";


/** Right panel: edits the selected block, or the page/project when nothing is selected. */
export function Inspector() {
  const doc = useViewDoc(); // fields show the words in the language being edited
  const selectedId = useEditor((s) => s.selectedId);
  const many = useEditor((s) => !!s.selectedId && s.multi.length > 1 && s.multi.includes(s.selectedId));
  const node = selectedId ? doc.nodes[selectedId] : undefined;
  if (many) return <MultiInspector />;
  return node ? <NodeInspector node={node} /> : <ProjectInspector />;
}

function NodeInspector({ node }: { node: DesignNode }) {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const setProps = useEditor((s) => s.setProps);
  const setStyle = useEditor((s) => s.setStyle);
  const deleteSelected = useEditor((s) => s.deleteSelected);
  const duplicateSelected = useEditor((s) => s.duplicateSelected);
  const nudgeSelected = useEditor((s) => s.nudgeSelected);
  const { plugins } = useHost();
  const setEditingId = useEditor((s) => s.setEditingId);
  const copySelected = useEditor((s) => s.copySelected);
  const paste = useEditor((s) => s.paste);
  const hasClipboard = useEditor((s) => !!s.clipboard);
  const copyStyle = useEditor((s) => s.copyStyle);
  const commentOn = useEditor((s) => s.commentOn);
  const hasComments = !!useHost().comments;

  const root = isRootNode(doc, node.id);
  const style = (patch: Partial<Style>) => setStyle(node.id, patch);
  const props = (patch: Record<string, unknown>) => setProps(node.id, patch);
  const hasText = node.type === "heading" || node.type === "text" || node.type === "button";

  return (
    <div className="bs-inspector">
      <div className="bs-inspector-head">
        <strong>{root ? (pageOrComponent(doc, pageId)?.component ? "🧩 Whole component" : "Page body") : nodeLabel(node, plugins, doc)}</strong>
        {!root && (
          <div className="bs-actions">
            <button type="button" title="Move up" onClick={() => nudgeSelected(-1)}>↑</button>
            <button type="button" title="Move down" onClick={() => nudgeSelected(1)}>↓</button>
            <button type="button" title="Duplicate (⌘D)" onClick={duplicateSelected}>⧉</button>
            <UngroupButton node={node} />
            <button type="button" title="Copy (⌘C), then paste anywhere, even on another page" onClick={copySelected}>⎘</button>
            {!pageOrComponent(doc, pageId)?.component && <SendToPage nodeId={node.id} />}
            {hasComments && <button type="button" title="Comment on this block (for your team)" onClick={() => commentOn({ pageId, nodeId: node.id })}>💬</button>}
            <button type="button" title="Copy style (⌥⌘C): its colors, font, spacing, corners and motion, to paste onto other blocks" onClick={copyStyle}>🖌</button>
            {hasClipboard && <button type="button" title="Paste (⌘V) after this" onClick={paste}>📋</button>}
            <button type="button" title="Delete (⌫)" className="is-danger" onClick={deleteSelected}>✕</button>
          </div>
        )}
      </div>

      <StyleClipBar />

      <Section title="Content">
        {node.type === "component" && <CopyFields node={node} />}
        {node.type === "embed" && <EmbedFields node={node} />}
        {node.type === "collection" && <CollectionFields node={node} />}
        <BindField node={node} />
        {node.type === "plugin" && <PluginFields node={node} />}
        {node.type === "menu" && <MenuFields node={node} />}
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
          <>
            <button type="button" className="bs-btn" onClick={() => setEditingId(node.id)}>✎ Edit text on the page</button>
            <p className="bs-hint" style={{ marginTop: 6 }}>Or double-click the text on the page.</p>
            <AiText node={node} />
          </>
        )}
        {node.type === "text" && (() => {
          const more = node.props.more;
          const long = node.props.text.length > 280;
          return (
            <>
              <CheckField label="Fold long text: show the first lines with “Read more”" checked={!!more}
                onChange={(on) => props({ more: on ? { lines: 4, label: "Read more", less: "Show less" } : undefined })} />
              {more ? (
                <>
                  <div className="bs-row">
                    <NumberField label="Lines shown" min={1} max={20} value={more.lines} onChange={(v) => props({ more: { ...more, lines: Math.max(1, Math.min(20, v ?? 4)) } })} />
                    <TextField label="Open words" value={more.label} onChange={(label) => props({ more: { ...more, label: label.slice(0, 30) } })} />
                    <TextField label="Close words" value={more.less} onChange={(less) => props({ more: { ...more, less: less.slice(0, 30) } })} />
                  </div>
                  <p className="bs-hint" style={{ marginTop: 0 }}>The page here shows all of it so you can edit; it folds in Preview and on your site. Screen readers always read all of it.</p>
                </>
              ) : long ? <p className="bs-hint" style={{ marginTop: 0 }}>Long text? Folding it keeps the page short, especially on phones.</p> : null}
            </>
          );
        })()}
        {node.type === "button" && (
          <>
            <TextField label="Label" value={node.props.label} onChange={(label) => props({ label })} />
            <LinkField value={node.props.href} onChange={(href) => props({ href })} />
            <ButtonLook node={node} />
          </>
        )}
        {node.type === "search" && (
          <>
            <TextField label="Hint in the box" value={node.props.placeholder} onChange={(placeholder) => props({ placeholder: placeholder.slice(0, 80) })} />
            <TextField label="When nothing matches" value={node.props.empty ?? ""} onChange={(empty) => props({ empty: empty.slice(0, 120) || undefined })} />
            <p className="bs-hint">Visitors find your pages and the items of your lists (team, services…) that have their own page, as they type. Pages hidden from search engines, password-protected pages and the Not found page aren't searched. Try it in Preview.</p>
          </>
        )}
        {node.type === "table" && <TableFields node={node} />}
        {node.type === "compare" && <CompareFields node={node} />}
        {node.type === "stat" && <StatFields node={node} />}
        {node.type === "list" && <ListFields node={node} />}
        {node.type === "ticker" && <TickerFields node={node} />}
        {node.type === "gallery" && <GalleryFields node={node} />}
        {node.type === "quote" && <QuoteFields node={node} />}
        {node.type === "logos" && <LogosFields node={node} />}
        {node.type === "steps" && <StepsFields node={node} />}
        {node.type === "plans" && <PlansFields node={node} />}
        {node.type === "toc" && <TocFields node={node} />}
        {node.type === "share" && <ShareFields node={node} />}
        {node.type === "icon" && <IconFields node={node} />}
        {node.type === "progress" && (
          <>
            <TextField label="Label" value={node.props.label} onChange={(label) => props({ label })} />
            <NumberField label="Filled (%)" min={0} max={100} value={node.props.value} onChange={(value) => props({ value: Math.min(100, Math.max(0, value ?? 0)) })} />
            <CheckField label="Show the percentage" checked={!!node.props.showValue} onChange={(showValue) => props({ showValue })} />
          </>
        )}
        {node.type === "container" && !root && <PopupFields node={node} />}
        {node.type === "container" && !root && <EveryPage node={node} />}
        {node.type === "container" && !root && !node.props.popup && <AnchorField node={node} />}
        {node.type === "container" && !root && !node.props.popup && (
          <CheckField label="✕ Visitors can close it (stays closed on their device until you change its words)" checked={!!node.props.dismiss}
            onChange={(dismiss) => props({ dismiss: dismiss || undefined })} />
        )}
        {node.type === "container" && !root && !node.props.popup && <TabsFields node={node} />}
        {node.type === "container" && !root && !node.props.popup && !node.props.tabs && <SliderFields node={node} />}
        {node.type === "container" && !root && <SectionLightbox node={node} />}
        {node.type === "container" && !root && <SaveSection id={node.id} />}
        {!root && node.type !== "component" && !(node.type === "container" && node.props.popup) && <MakeComponent />}
        {node.type === "spacer" && (
          <NumberField label="Height (px)" min={4} max={400} value={node.props.height} onChange={(height) => props({ height: Math.min(400, Math.max(4, height ?? 48)) })} />
        )}
        {node.type === "divider" && (
          <>
            <div className="bs-row">
              <NumberField label="Thickness" min={1} max={12} value={node.props.thickness} onChange={(thickness) => props({ thickness: thickness ?? 1 })} />
              <NumberField label="Width (%)" min={5} max={100} value={node.props.width} onChange={(width) => props({ width: width ?? 100 })} />
            </div>
            <SelectField label="Line" value={node.props.lineStyle} options={[{ value: "solid", label: "Solid" }, { value: "dashed", label: "Dashed" }, { value: "dotted", label: "Dotted" }]}
              onChange={(lineStyle) => props({ lineStyle })} />
            <ColorField label="Color" value={node.props.color} onChange={(color) => props({ color })} />
          </>
        )}
        {node.type === "video" && <VideoFields node={node} />}
        {node.type === "map" && (
          <>
            <TextField label="Address" value={node.props.address} onChange={(address) => props({ address })} />
            <NumberField label="Zoom (3 = far, 20 = close)" min={3} max={20} value={node.props.zoom} onChange={(zoom) => props({ zoom: zoom ?? 15 })} />
          </>
        )}
        {node.type === "social" && <SocialFields node={node} />}
        {node.type === "faq" && <FaqFields node={node} />}
        {node.type === "slideshow" && <SlideshowFields node={node} />}
        {node.type === "countdown" && <CountdownFields node={node} />}
        {node.type === "form" && <FormFields node={node} />}
        {node.type === "image" && (
          <>
            <ImageFields node={node} />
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
        {!root && <PositionField node={node} onChange={(place) => style({ place })} />}
        {hasText && (
          <>
            {(node.type === "heading" || node.type === "text") && <TextStyleField node={node} />}
            <ColorField label="Text color" value={node.style.color} onChange={(color) => style({ color })} />
            <FontField label="Font" value={node.style.fontFamily} defaultLabel={node.type === "heading" ? "Site's headings font" : "Site's font"}
              onChange={(fontFamily) => style({ fontFamily })} />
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
            {node.type !== "button" && <SelectField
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
            />}
          </>
        )}
        <ColorField label="Background" value={node.style.backgroundColor} onChange={(backgroundColor) => style({ backgroundColor })} />
        {(node.type === "container" || node.type === "text" || node.type === "heading") && <BackgroundFields node={node} />}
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
          <>
            <ColorField label="Border color" value={node.style.borderColor} onChange={(borderColor) => style({ borderColor })} />
            <div className="bs-row">
              <SelectField label="Border line" value={node.style.borderStyle ?? "solid"} onChange={(v) => style({ borderStyle: v === "solid" ? undefined : v })}
                options={[{ value: "solid", label: "Solid" }, { value: "dashed", label: "Dashed" }, { value: "dotted", label: "Dotted" }, { value: "double", label: "Double" }]} />
              <SelectField label="Border on" value={node.style.borderSides ?? "all"} onChange={(v) => style({ borderSides: v === "all" ? undefined : v })}
                options={[{ value: "all", label: "All sides" }, { value: "bottom", label: "Bottom only (a line under)" }, { value: "top", label: "Top only" },
                  { value: "left", label: "Left only (a stripe)" }, { value: "right", label: "Right only" }, { value: "topbottom", label: "Top and bottom" }, { value: "leftright", label: "Left and right" }]} />
            </div>
            {node.style.borderStyle === "double" && (node.style.borderWidth ?? 0) < 3 && <p className="bs-hint" style={{ marginTop: 0 }}>A double line needs a border width of 3 or more to show both lines.</p>}
          </>
        )}
        {(node.type === "heading" || node.type === "text" || node.type === "button" || node.type === "container") && (
          <SelectField label={node.type === "container" ? "Text shadow (for all the words inside)" : "Text shadow"} value={node.style.textShadow ?? "none"}
            onChange={(v) => style({ textShadow: v === "none" ? undefined : v })}
            options={[{ value: "none", label: "None" }, { value: "soft", label: "Soft (readable over photos)" }, { value: "strong", label: "Strong (busy photos)" }, { value: "glow", label: "Glow" }]} />
        )}
        {!root && (
          <>
            <div className="bs-row">
              <SelectField label="Shadow" value={node.style.shadow ?? "none"}
                options={[{ value: "none", label: "None" }, { value: "soft", label: "Soft" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large (floating)" }, { value: "color", label: "Glow in the site's color" }]}
                onChange={(shadow) => style({ shadow: shadow === "none" ? undefined : shadow })} />
              <NumberField label="Opacity (%)" min={10} max={100} step={5} value={node.style.opacity ?? 100}
                onChange={(v) => style({ opacity: v === undefined || v >= 100 ? undefined : Math.max(10, Math.min(100, v)) })} />
            </div>
            {node.type === "container" && (
              <CheckField label="Frosted glass (see-through, blurs what's behind it)" checked={!!node.style.glass} onChange={(glass) => style({ glass: glass || undefined })} />
            )}
            {node.style.glass && <p className="bs-hint" style={{ marginTop: 0 }}>Looks best over a photo or a colorful background. Its background color sets the glass tint.</p>}
          </>
        )}
      </Section>

      {!root && <AnimationSection node={node} />}
      <TestSection node={node} />
      <PhoneSection node={node} root={root} hasText={hasText} />
      {!root && <ScheduleSection node={node} />}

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
  if (pageOrComponent(doc, pageId)?.component) return <ComponentInspector componentId={pageId} />;
  return <PageInspector />;
}

function PageInspector() {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const commit = useEditor((s) => s.commit);
  const removePage = useEditor((s) => s.removePage);
  const showDialog = useEditor((s) => s.showDialog);
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0]!;

  const updateSeo = (patch: { title?: string; description?: string; image?: string; noindex?: boolean }) =>
    commit((d) => ({ ...d, pages: d.pages.map((p) => (p.id === page.id ? { ...p, seo: { ...p.seo, ...patch } } : p)) }), `seo:${page.id}:${Object.keys(patch).join()}`);
  const updatePage = (patch: { name?: string; path?: string }) =>
    commit((d) => ({ ...d, pages: d.pages.map((p) => (p.id === page.id ? { ...p, ...patch } : p)) }), `page:${page.id}:${Object.keys(patch).join()}`);

  return (
    <div className="bs-inspector">
      <div className="bs-inspector-head">
        <strong>Project</strong>
      </div>

      <Section title="This page">
        <TextField label="Page name" value={page.name} onChange={(name) => updatePage({ name })} />
        {page.collection ? (
          <ItemPathField pageId={page.id} path={page.path} />
        ) : page.id !== doc.pages[0]!.id ? <PathField pageId={page.id} path={page.path} /> : <p className="bs-hint" style={{ marginTop: 0 }}>Address: / (the home page)</p>}
        <PageTranslation pageId={page.id} />
        <PageLockFields page={page} home={page.id === doc.pages[0]!.id || page.path === "/"} />
        <PageMusic pageId={page.id} />
        <h4 className="bs-subhead">Search and sharing</h4>
        <TextField label={`Title in Google (${(page.seo?.title ?? "").length}/60)`} value={page.seo?.title ?? ""}
          onChange={(title) => updateSeo({ title: title.slice(0, 70) || undefined })} />
        <TextField label={`Description (${(page.seo?.description ?? "").length}/160)`} multiline value={page.seo?.description ?? ""}
          onChange={(description) => updateSeo({ description: description.slice(0, 170) || undefined })} />
        <AiSeo pageId={page.id} onWrite={(seo) => updateSeo(seo)} />
        <ImageUpload src={page.seo?.image ?? ""} onChange={(image) => updateSeo({ image })} />
        <p className="bs-hint" style={{ marginTop: 0 }}>Blank = your site's usual title and description. The picture shows when someone shares the page.</p>
        {page.id !== doc.pages[0]!.id && (
          <CheckField label="Hide this page from search engines" checked={!!page.seo?.noindex} onChange={(noindex) => updateSeo({ noindex: noindex || undefined })} />
        )}
        <SearchPreview doc={doc} page={page} />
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

      <ContactButtonsSection />
      <MusicAndSounds />
      <RedirectsSection />
      <PrivacySection />

      <Section title="Loading screen">
        <SelectField label="While a page opens" value={doc.theme.loader ?? "none"}
          options={[{ value: "none", label: "Nothing" }, { value: "bar", label: "Loading bar along the top" }, { value: "splash", label: "Splash screen with your name" }]}
          onChange={(loader) => commit((d) => ({ ...d, theme: { ...d.theme, loader: loader === "none" ? undefined : loader } }))} />
        <p className="bs-hint" style={{ marginTop: 0 }}>Shows on your live site and in Preview.</p>
      </Section>
      <Section title="Theme">
        <ColorField
          label="Brand color (buttons)"
          value={doc.theme.primaryColor}
          onChange={(primaryColor) =>
            commit((d) => ({ ...d, theme: { ...d.theme, primaryColor: primaryColor ?? "#4f6bff" } }), "theme:color")
          }
        />
        <FontField label="Main font" value={doc.theme.fontFamily}
          onChange={(fontFamily) => commit((d) => ({ ...d, theme: { ...d.theme, fontFamily: fontFamily ?? "system-ui, sans-serif" } }))} />
        <FontField label="Headings font" value={doc.theme.headingFont} defaultLabel="Same as main font"
          onChange={(headingFont) => commit((d) => ({ ...d, theme: { ...d.theme, headingFont } }))} />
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


const MENU_STYLES = [
  { value: "classic", label: "Classic: logo left, links right" },
  { value: "centered", label: "Centered: logo on top" },
  { value: "pill", label: "Pill: floating rounded bar" },
  { value: "underline", label: "Underline: minimal" },
  { value: "bold", label: "Bold: brand-color bar" },
] as const;

/** The menu: its look, where it sits, the hamburger, the logo, and its links (with drop-downs). */
function MenuFields({ node }: { node: MenuNode }) {
  const doc = useEditor((s) => s.doc);
  const pageId = useEditor((s) => s.pageId);
  const setProps = useEditor((s) => s.setProps);
  const setStyle = useEditor((s) => s.setStyle);
  const p = node.props;
  const props = (patch: Partial<MenuNode["props"]>) => setProps(node.id, patch);
  const items = (next: MenuItem[]) => props({ items: next });
  const edit = (i: number, patch: Partial<MenuItem>) => items(p.items.map((it, k) => (k === i ? { ...it, ...patch } : it)));
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= p.items.length) return;
    const next = [...p.items];
    [next[i], next[j]] = [next[j]!, next[i]!];
    items(next);
  };
  return (
    <>
      <SelectField label="Style" value={p.variant} options={MENU_STYLES.map((o) => ({ ...o }))} onChange={(variant) => props({ variant })} />
      <div className="bs-row">
        <SelectField label="Position" value={p.placement} options={[{ value: "top", label: "Top of the page" }, { value: "side", label: "Side of the page" }]}
          onChange={(placement) => props({ placement })} />
        <SelectField label="☰ Hamburger menu" value={p.hamburger}
          options={[{ value: "phones", label: "On phones" }, { value: "always", label: "Always" }, { value: "never", label: "Never" }]}
          onChange={(hamburger) => props({ hamburger })} />
      </div>
      {p.placement === "top" && <CheckField label="Stay at the top while scrolling" checked={!!p.sticky} onChange={(sticky) => props({ sticky: sticky || undefined })} />}
      {p.placement === "side" && <p className="bs-hint" style={{ marginTop: 0 }}>Side menus sit beside the page when they're the first block on it. On phones they become a top bar.</p>}
      <TextField label="Name shown in the menu" value={p.brand} onChange={(brand) => props({ brand })} />
      <ImageUpload src={p.logo ?? ""} onChange={(logo) => props({ logo })} />
      <TextField label="Logo URL (optional)" value={p.logo ?? ""} onChange={(logo) => props({ logo: logo || undefined })} />
      <div className="bs-row">
        <ColorField label="Background" value={node.style.backgroundColor} onChange={(backgroundColor) => setStyle(node.id, { backgroundColor })} />
        <ColorField label="Text" value={node.style.color} onChange={(color) => setStyle(node.id, { color })} />
      </div>

      <h4 className="bs-subhead">Links</h4>
      {p.items.map((item, i) => (
        <div key={i} className="bs-menu-item">
          <div className="bs-row">
            <TextField label={`Link ${i + 1}`} value={item.label} onChange={(label) => edit(i, { label })} />
            <div className="bs-actions" style={{ alignSelf: "flex-end" }}>
              <button type="button" title="Move up" onClick={() => move(i, -1)}>↑</button>
              <button type="button" title="Move down" onClick={() => move(i, 1)}>↓</button>
              <button type="button" title="Remove" className="is-danger" onClick={() => items(p.items.filter((_, k) => k !== i))}>✕</button>
            </div>
          </div>
          {item.children?.length ? (
            <p className="bs-hint" style={{ marginTop: 0 }}>Opens a drop-down with these links:</p>
          ) : (
            <>
              <LinkField value={item.href} onChange={(href) => edit(i, { href })} />
            </>
          )}
          {(item.children ?? []).map((c, j) => (
            <div key={j} className="bs-menu-sub">
              <div className="bs-row">
                <TextField label="Drop-down link" value={c.label} onChange={(label) => edit(i, { children: item.children!.map((x, k) => (k === j ? { ...x, label } : x)) })} />
                <LinkField value={c.href} onChange={(href) => edit(i, { children: item.children!.map((x, k) => (k === j ? { ...x, href } : x)) })} />
                <div className="bs-actions" style={{ alignSelf: "flex-end" }}>
                  <button type="button" title="Remove" className="is-danger"
                    onClick={() => { const rest = item.children!.filter((_, k) => k !== j); edit(i, { children: rest.length ? rest : undefined }); }}>✕</button>
                </div>
              </div>
            </div>
          ))}
          {(item.children?.length ?? 0) < 12 && (
            <button type="button" className="bs-btn bs-btn-small" onClick={() => edit(i, { children: [...(item.children ?? []), { label: "New link", href: "#/" }] })}>
              ＋ {item.children?.length ? "Drop-down link" : "Make it a drop-down"}
            </button>
          )}
        </div>
      ))}
      <div className="bs-row">
        {p.items.length < 12 && <button type="button" className="bs-btn" onClick={() => items([...p.items, { label: "New link", href: "#/" }])}>＋ Add link</button>}
        <button type="button" className="bs-btn" title="Replace the links with this project's pages"
          onClick={() => items(doc.pages.slice(0, 12).map((pg) => ({ label: pg.name, href: `#${pg.path}` })))}>Use my pages</button>
        {(() => {
          const here = doc.pages.find((pg) => pg.id === pageId);
          const secs = here ? sectionAnchors(doc, here.id) : [];
          return secs.length > 0 && here ? (
            <button type="button" className="bs-btn" title="One-page site: each link jumps to a section of this page"
              onClick={() => items(secs.slice(0, 12).map((a) => ({ label: a.label.slice(0, 60), href: `#${here.path}#${a.anchor}` })))}>Use this page's sections</button>
          ) : null;
        })()}
      </div>

      <h4 className="bs-subhead">Button</h4>
      <CheckField label="Show a button at the end" checked={!!p.cta} onChange={(on) => props({ cta: on ? { label: "Book now", href: "#/" } : undefined })} />
      {p.cta && (
        <>
          <TextField label="Button text" value={p.cta.label} onChange={(label) => props({ cta: { ...p.cta!, label } })} />
          <LinkField value={p.cta.href} onChange={(href) => props({ cta: { ...p.cta!, href } })} />
        </>
      )}
    </>
  );
}


const ICONS = ["→", "↗", "★", "♥", "✓", "📅", "🛒", "📞", "✉", "▶"];

/** A button's look: 6 styles, shape, size, icon, hover effect, full width, or opening a pop-up. */
function ButtonLook({ node }: { node: ButtonNode }) {
  const doc = useEditor((s) => s.doc);
  const setProps = useEditor((s) => s.setProps);
  const setStyle = useEditor((s) => s.setStyle);
  const p = node.props;
  const props = (patch: Partial<ButtonNode["props"]>) => setProps(node.id, patch);
  // Its icon: none, a built-in line icon, or an emoji/symbol (typed or picked)
  const [emoji, setEmoji] = useState(false);
  const iconMode = p.lineIcon !== undefined ? "line" : p.icon || emoji ? "emoji" : "none";
  const popups = Object.values(doc.nodes).filter((n): n is ContainerNode => n.type === "container" && !!n.props.popup);
  const pickLook = (variant: string) => {
    if (variant === "original") return props({ variant: undefined });
    // The look sets the colors and spacing, so clear the old ones
    setStyle(node.id, { backgroundColor: undefined, color: undefined, borderWidth: undefined, borderColor: undefined, padding: undefined, paddingX: undefined, paddingY: undefined, borderRadius: undefined });
    props({ variant: variant as ButtonNode["props"]["variant"] });
  };
  return (
    <>
      <h4 className="bs-subhead">Look</h4>
      <div className="bs-looks">
        {(["solid", "outline", "soft", "ghost", "gradient", "link"] as const).map((v) => (
          <button key={v} type="button" className={`bs-look is-${v}${p.variant === v ? " is-active" : ""}`} onClick={() => pickLook(v)}>{v}</button>
        ))}
      </div>
      {p.variant && (
        <>
          <div className="bs-row">
            <SelectField label="Shape" value={p.shape ?? "rounded"} options={[{ value: "rounded", label: "Rounded" }, { value: "pill", label: "Pill" }, { value: "square", label: "Square" }]}
              onChange={(shape) => props({ shape })} />
            <SelectField label="Size" value={p.size ?? "medium"} options={[{ value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" }]}
              onChange={(size) => props({ size })} />
          </div>
          <button type="button" className="bs-btn bs-btn-small" onClick={() => pickLook("original")}>Back to the original look</button>
        </>
      )}
      <SelectField label="When hovered" value={p.hover ?? "none"}
        options={[{ value: "none", label: "No effect" }, { value: "lift", label: "Lift" }, { value: "grow", label: "Grow" }, { value: "glow", label: "Glow" }, { value: "shine", label: "Shine" }]}
        onChange={(hover) => props({ hover: hover === "none" ? undefined : hover })} />
      <div className="bs-field">
        <span className="bs-field-label">Icon (optional)</span>
        <div className="bs-segmented" role="radiogroup" aria-label="Button icon">
          {([["none", "None"], ["line", "Line icon"], ["emoji", "Emoji or symbol"]] as const).map(([m, label]) => (
            <button key={m} type="button" role="radio" aria-checked={iconMode === m} className={iconMode === m ? "is-active" : undefined}
              onClick={() => {
                setEmoji(m === "emoji");
                props(m === "none" ? { icon: undefined, lineIcon: undefined } : m === "line" ? { icon: undefined, lineIcon: p.lineIcon ?? "arrow-right" } : { lineIcon: undefined });
              }}>{label}</button>
          ))}
        </div>
      </div>
      {iconMode === "line" && <IconPicker value={p.lineIcon} onChange={(lineIcon) => props({ lineIcon, icon: undefined })} />}
      {iconMode === "emoji" && (
        <>
          <TextField label="Emoji or symbol" value={p.icon ?? ""} onChange={(icon) => props({ icon: icon.slice(0, 4) || undefined })} />
          <div className="bs-chips">
            {ICONS.map((i) => <button key={i} type="button" className="bs-chip" onClick={() => props({ icon: i })}>{i}</button>)}
          </div>
        </>
      )}
      {(p.icon || p.lineIcon) && <CheckField label="Icon after the text" checked={!!p.iconAfter} onChange={(iconAfter) => props({ iconAfter: iconAfter || undefined })} />}
      <CheckField label="Full width" checked={!!p.fullWidth} onChange={(fullWidth) => props({ fullWidth: fullWidth || undefined })} />
      <SoundPicker label="Sound when clicked" value={p.sound ?? ""} allowNone
        defaultLabel={doc.theme.sounds?.click ? `The site's (${doc.theme.sounds.click})` : "The site's (none set)"}
        onChange={(sound) => props({ sound: (sound || undefined) as ButtonNode["props"]["sound"] })} />
      <SelectField label="Opens a pop-up instead" value={p.opens ?? ""}
        options={[{ value: "", label: popups.length ? "No, it's a link" : "No pop-ups yet (add one from Blocks)" }, ...popups.map((n) => ({ value: n.id, label: n.props.popup!.name || "Pop-up" }))]}
        onChange={(opens) => props({ opens: opens || undefined })} />
    </>
  );
}

/** Pop-up settings for a section (or a button to turn a section into a pop-up). */
function PopupFields({ node }: { node: ContainerNode }) {
  const setProps = useEditor((s) => s.setProps);
  const popup = node.props.popup;
  const set = (patch: Partial<Popup> | null) => setProps(node.id, { popup: patch === null ? undefined : { ...(popup as Popup), ...patch } });
  if (!popup) {
    return (
      <button type="button" className="bs-btn bs-btn-small" onClick={() => setProps(node.id, { popup: { name: "Pop-up", opens: "button", size: "medium", position: "center" } })}>
        Make this section a pop-up
      </button>
    );
  }
  return (
    <>
      <h4 className="bs-subhead">Pop-up</h4>
      <TextField label="Name (for you)" value={popup.name} onChange={(name) => set({ name })} />
      <SelectField label="Opens" value={popup.opens}
        options={[{ value: "button", label: "When a button is clicked" }, { value: "delay", label: "By itself after a few seconds" }, { value: "leave", label: "When the visitor is about to leave" }]}
        onChange={(opens) => set({ opens })} />
      {popup.opens === "delay" && <NumberField label="After (seconds)" min={0} max={120} value={popup.delay ?? 5} onChange={(delay) => set({ delay: delay ?? 0 })} />}
      {popup.opens !== "button" && <CheckField label="Only once per visit" checked={!!popup.once} onChange={(once) => set({ once })} />}
      {popup.opens === "button" && <p className="bs-hint" style={{ marginTop: 0 }}>Pick a button, then choose this pop-up under "Opens a pop-up instead".</p>}
      <div className="bs-row">
        <SelectField label="Size" value={popup.size} options={[{ value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" }, { value: "full", label: "Full screen" }]}
          onChange={(size) => set({ size })} />
        <SelectField label="Position" value={popup.position} options={[{ value: "center", label: "Center" }, { value: "bottom", label: "Bottom sheet" }, { value: "corner", label: "Corner" }]}
          onChange={(position) => set({ position })} />
      </div>
      <p className="bs-hint" style={{ marginTop: 0 }}>Visitors close it with ✕, a tap outside it, or Esc. Try it with Preview.</p>
      <button type="button" className="bs-btn bs-btn-small" onClick={() => set(null)}>Turn back into a normal section</button>
    </>
  );
}

const EFFECT_LABELS: Record<string, string> = {
  fade: "Fade in", "slide-up": "Slide up", "slide-down": "Slide down", "slide-left": "Slide in from the right", "slide-right": "Slide in from the left", zoom: "Zoom in", blur: "Blur in",
};

const HOVER_LABELS: Record<(typeof HOVER_EFFECTS)[number], string> = {
  lift: "Lift up", grow: "Grow a little", shadow: "Deeper shadow", glow: "Glow in my brand color", tilt: "Tilt in 3D toward the mouse", dim: "Fade a little",
};
const TEXT_EFFECT_LABELS: Record<(typeof TEXT_EFFECTS)[number], string> = {
  typing: "Types itself out", words: "Words rise in one by one", highlight: "Highlighter stroke", gradient: "Moving color gradient",
};

/** Motion: how the block comes into view, what it does on hover and while scrolling, and headline effects. */
function AnimationSection({ node }: { node: DesignNode }) {
  const setStyle = useEditor((s) => s.setStyle);
  const setProps = useEditor((s) => s.setProps);
  const a = node.style.animate;
  const set = (patch: Partial<Animation> | null) => setStyle(node.id, { animate: patch === null ? undefined : { effect: "fade", ...a, ...patch } as Animation });
  const isBox = node.type === "container" && node.children.length > 1;
  return (
    <Section title="Motion">
      {node.type === "heading" && (
        <SelectField label="Headline effect" value={node.props.effect ?? "none"}
          options={[{ value: "none", label: "None" }, ...TEXT_EFFECTS.map((v) => ({ value: v, label: TEXT_EFFECT_LABELS[v] }))]}
          onChange={(effect) => setProps(node.id, { effect: effect === "none" ? undefined : effect })} />
      )}
      <SelectField label="As it comes into view" value={a?.effect ?? "none"}
        options={[{ value: "none", label: "No animation" }, ...ANIMATIONS.map((v) => ({ value: v, label: EFFECT_LABELS[v] ?? v }))]}
        onChange={(effect) => set(effect === "none" ? null : { effect: effect as Animation["effect"] })} />
      {a && (
        <>
          {isBox && (
            <CheckField label="The blocks inside appear one after another" checked={!!a.stagger}
              onChange={(on) => set({ stagger: on ? 120 : undefined })} />
          )}
          <div className="bs-row">
            <NumberField label="Speed (ms)" min={100} max={4000} step={50} value={a.duration ?? 700} onChange={(duration) => set({ duration })} />
            {a.stagger ? (
              <NumberField label="Gap between (ms)" min={20} max={1000} step={10} value={a.stagger} onChange={(stagger) => set({ stagger: stagger || 120 })} />
            ) : (
              <NumberField label="Wait (ms)" min={0} max={4000} step={50} value={a.delay ?? 0} onChange={(delay) => set({ delay })} />
            )}
          </div>
          <CheckField label="Fade out when scrolling past" checked={!!a.out} onChange={(out) => set({ out: out || undefined })} />
        </>
      )}
      <SelectField label="When the mouse is over it" value={node.style.hover ?? "none"}
        options={[{ value: "none", label: "Nothing" }, ...HOVER_EFFECTS.map((v) => ({ value: v, label: HOVER_LABELS[v] }))]}
        onChange={(hover) => setStyle(node.id, { hover: hover === "none" ? undefined : hover })} />
      <SelectField label="While the page scrolls" value={node.style.scroll ?? "none"}
        options={[
          { value: "none" as const, label: "Scrolls normally" },
          ...(node.style.backgroundImage || node.style.scroll === "parallax" ? [{ value: "parallax" as const, label: "Background photo moves slower (parallax)" }] : []),
          { value: "sticky" as const, label: "Stays on screen (sticky)" },
        ]}
        onChange={(scroll) => setStyle(node.id, { scroll: scroll === "none" ? undefined : scroll })} />
      <p className="bs-hint" style={{ marginTop: 0 }}>See it move in Preview. People who turn off motion on their device get a still page.</p>
    </Section>
  );
}


/** A photo behind the section (darkened so text stays readable) or a gradient. */
function BackgroundFields({ node }: { node: DesignNode }) {
  const setStyle = useEditor((s) => s.setStyle);
  const st = node.style;
  return (
    <>
      <h4 className="bs-subhead">Background photo, gradient or pattern</h4>
      <ImageUpload src={st.backgroundImage ?? ""} onChange={(backgroundImage) => setStyle(node.id, { backgroundImage, overlay: st.overlay ?? 35 })} />
      <TextField label="Photo URL" value={st.backgroundImage ?? ""} onChange={(v) => setStyle(node.id, { backgroundImage: v || undefined })} />
      {safeUrl(st.backgroundImage) && (
        <FocusPicker src={st.backgroundImage!} value={st.backgroundFocus} onChange={(backgroundFocus) => setStyle(node.id, { backgroundFocus })} />
      )}
      {st.backgroundImage && (
        <NumberField label="Darken the photo (%)" min={0} max={90} step={5} value={st.overlay ?? 0} onChange={(overlay) => setStyle(node.id, { overlay: overlay || undefined })} />
      )}
      <CheckField label="Gradient" checked={!!st.gradient}
        onChange={(on) => setStyle(node.id, { gradient: on ? { from: "#6366f1", to: "#ec4899", angle: 135 } : undefined })} />
      {st.gradient && (
        <>
          <div className="bs-row">
            <ColorField label="From" value={st.gradient.from} onChange={(from) => setStyle(node.id, { gradient: { ...st.gradient!, from: from ?? "#6366f1" } })} />
            <ColorField label="To" value={st.gradient.to} onChange={(to) => setStyle(node.id, { gradient: { ...st.gradient!, to: to ?? "#ec4899" } })} />
          </div>
          <NumberField label="Angle (°)" min={0} max={360} step={15} value={st.gradient.angle} onChange={(angle) => setStyle(node.id, { gradient: { ...st.gradient!, angle: angle ?? 135 } })} />
        </>
      )}
      <PatternPicker node={node} />
      {node.type === "container" && <SectionLayerFields node={node} />}
    </>
  );
}

const NETWORK_LABELS: Record<string, string> = {
  instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", x: "X (Twitter)", youtube: "YouTube", linkedin: "LinkedIn",
  whatsapp: "WhatsApp", pinterest: "Pinterest", email: "Email", phone: "Phone", website: "Website",
};

/** Social links: which profiles, and how they look. */
function SocialFields({ node }: { node: SocialNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const links = (next: SocialNode["props"]["links"]) => setProps(node.id, { links: next });
  return (
    <>
      <div className="bs-row">
        <SelectField label="Look" value={p.look} options={[{ value: "brand", label: "Brand colors" }, { value: "mono", label: "My brand color" }, { value: "outline", label: "Outline" }]}
          onChange={(look) => setProps(node.id, { look })} />
        <SelectField label="Shape" value={p.shape} options={[{ value: "circle", label: "Round icons" }, { value: "pill", label: "With names" }]}
          onChange={(shape) => setProps(node.id, { shape })} />
      </div>
      {p.links.map((l, i) => (
        <div key={i} className="bs-menu-item">
          <div className="bs-row">
            <SelectField label="Network" value={l.network} options={SOCIAL_NETWORKS.map((n) => ({ value: n, label: NETWORK_LABELS[n] ?? n }))}
              onChange={(network) => links(p.links.map((x, k) => (k === i ? { ...x, network } : x)))} />
            <div className="bs-actions" style={{ alignSelf: "flex-end" }}>
              <button type="button" title="Remove" className="is-danger" onClick={() => links(p.links.filter((_, k) => k !== i))}>✕</button>
            </div>
          </div>
          <TextField label={l.network === "email" ? "Email address" : l.network === "phone" ? "Phone number" : "Link to your profile"} value={l.url}
            onChange={(url) => links(p.links.map((x, k) => (k === i ? { ...x, url } : x)))} />
        </div>
      ))}
      {p.links.length < 12 && <button type="button" className="bs-btn" onClick={() => links([...p.links, { network: "website", url: "https://" }])}>＋ Add a link</button>}
    </>
  );
}


/** Plays a sound effect in the editor (the same sounds the live site makes). */
function preview(sound: string, volume = 0.6) {
  const w = window as unknown as { __ksSynth?: (n: string, v: number) => void };
  if (!w.__ksSynth) new Function(SYNTH_JS)();
  w.__ksSynth?.(sound, volume);
}

const SOUND_LABELS: Record<Sound, string> = {
  pop: "Pop", tick: "Tick", click: "Click", chime: "Chime", bubble: "Bubble", whoosh: "Whoosh", success: "Success", soft: "Soft tap",
};

function SoundPicker({ label, value, onChange, allowNone, defaultLabel }: {
  label: string; value: string; onChange: (v: string) => void; allowNone?: boolean; defaultLabel?: string;
}) {
  return (
    <div className="bs-row" style={{ alignItems: "flex-end" }}>
      <SelectField label={label} value={value}
        options={[{ value: "", label: defaultLabel ?? "No sound" }, ...(allowNone ? [{ value: "none", label: "No sound" }] : []), ...SOUNDS.map((x) => ({ value: x, label: SOUND_LABELS[x] }))]}
        onChange={onChange} />
      <button type="button" className="bs-btn" title="Hear it" disabled={!value || value === "none"} onClick={() => preview(value)} style={{ flex: "0 0 auto", marginBottom: 8 }}>▶</button>
    </div>
  );
}

/** Pick a music file: upload it (when the host can) or paste a link. */
function MusicFile({ src, onChange }: { src: string; onChange: (src: string) => void }) {
  const { onUploadAudio } = useHost();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [playing, setPlaying] = useState<HTMLAudioElement | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file || !onUploadAudio) return;
    setBusy(true);
    setError(undefined);
    try {
      onChange(await onUploadAudio(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that file");
    } finally {
      setBusy(false);
    }
  };
  const toggle = () => {
    if (playing) {
      playing.pause();
      setPlaying(null);
      return;
    }
    const a = new window.Audio(src);
    a.volume = 0.6;
    a.play().then(() => setPlaying(a)).catch(() => setError("Couldn't play that file"));
    a.onended = () => setPlaying(null);
  };
  return (
    <div className="bs-upload">
      {onUploadAudio && (
        <label className={`bs-btn is-primary bs-upload-btn${busy ? " is-busy" : ""}`}>
          {busy ? "Uploading…" : src ? "Replace the song" : "Upload a song (MP3, M4A)"}
          <input type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/ogg,audio/wav,.mp3,.m4a,.ogg,.wav" hidden disabled={busy}
            onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      <TextField label="Or a link to a music file" value={src} onChange={onChange} />
      {src && <button type="button" className="bs-btn" onClick={toggle}>{playing ? "⏸ Stop" : "▶ Listen"}</button>}
      {error && <p className="bs-upload-error">{error}</p>}
    </div>
  );
}

/** Background music and sound effects for the whole site. */
function MusicAndSounds() {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const music = doc.theme.music;
  const sounds = doc.theme.sounds;
  const setMusic = (patch: Partial<Music> | null) =>
    commit((d) => ({ ...d, theme: { ...d.theme, music: patch === null ? undefined : { src: "", volume: 40, loop: true, start: "tap", pages: "all", ...d.theme.music, ...patch } } }), "music");
  const setSounds = (patch: Partial<Sounds>) => commit((d) => ({ ...d, theme: { ...d.theme, sounds: { volume: 50, ...d.theme.sounds, ...patch } } }), "sounds");
  const pages = music?.pages ?? "all";
  return (
    <Section title="Music and sounds">
      <h4 className="bs-subhead" style={{ marginTop: 0 }}>Background music</h4>
      {!music ? (
        <button type="button" className="bs-btn" onClick={() => setMusic({})}>＋ Add background music</button>
      ) : (
        <>
          <MusicFile src={music.src} onChange={(src) => setMusic({ src })} />
          <NumberField label="Volume (%)" min={0} max={100} step={5} value={music.volume} onChange={(volume) => setMusic({ volume: volume ?? 40 })} />
          <SelectField label="Starts" value={music.start}
            options={[{ value: "tap", label: "On the visitor's first tap or click" }, { value: "button", label: "Only when they press ♪" }]}
            onChange={(start) => setMusic({ start })} />
          <CheckField label="Play on repeat" checked={music.loop} onChange={(loop) => setMusic({ loop })} />
          <SelectField label="Plays on" value={pages === "all" ? "all" : "some"}
            options={[{ value: "all", label: "Every page" }, { value: "some", label: "Only the pages I choose" }]}
            onChange={(v) => setMusic({ pages: v === "all" ? "all" : [doc.pages[0]!.id] })} />
          {pages !== "all" && doc.pages.map((pg) => (
            <CheckField key={pg.id} label={pg.name} checked={pages.includes(pg.id)}
              onChange={(on) => setMusic({ pages: on ? [...pages, pg.id] : pages.filter((x) => x !== pg.id) })} />
          ))}
          <p className="bs-hint" style={{ marginTop: 0 }}>Browsers only allow sound after a visitor taps or clicks, so music starts then. A ♪ button lets them pause it.
            Only use music you have the rights to (your own, licensed, or royalty-free).</p>
          <button type="button" className="bs-btn is-danger" onClick={() => setMusic(null)}>Remove the music</button>
        </>
      )}
      <h4 className="bs-subhead">Sound effects</h4>
      <SoundPicker label="When something is clicked" value={sounds?.click ?? ""} onChange={(v) => setSounds({ click: (v || undefined) as Sound | undefined })} />
      <SoundPicker label="When a button is hovered (mouse)" value={sounds?.hover ?? ""} onChange={(v) => setSounds({ hover: (v || undefined) as Sound | undefined })} />
      <SoundPicker label="When a pop-up opens" value={sounds?.popup ?? ""} onChange={(v) => setSounds({ popup: (v || undefined) as Sound | undefined })} />
      {(sounds?.click || sounds?.hover || sounds?.popup) && (
        <NumberField label="Sound volume (%)" min={0} max={100} step={5} value={sounds?.volume ?? 50} onChange={(volume) => setSounds({ volume: volume ?? 50 })} />
      )}
      <p className="bs-hint" style={{ marginTop: 0 }}>Visitors can turn all sound off with the speaker button. Check them with Preview.</p>
    </Section>
  );
}

/** This page's music: the site's, its own song, or none. */
function PageMusic({ pageId }: { pageId: string }) {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const page = doc.pages.find((p) => p.id === pageId)!;
  const mode = page.music === "off" ? "off" : page.music ? "own" : "site";
  const set = (music: (typeof page)["music"]) => commit((d) => ({ ...d, pages: d.pages.map((p) => (p.id === pageId ? { ...p, music } : p)) }), `pagemusic:${pageId}`);
  return (
    <>
      <h4 className="bs-subhead">Music on this page</h4>
      <SelectField label="This page plays" value={mode}
        options={[{ value: "site", label: doc.theme.music ? "The site's music (if it plays here)" : "No music (the site has none)" }, { value: "own", label: "Its own song" }, { value: "off", label: "No music" }]}
        onChange={(v) => set(v === "off" ? "off" : v === "own" ? { src: typeof page.music === "object" ? page.music.src : "" } : undefined)} />
      {typeof page.music === "object" && <MusicFile src={page.music.src} onChange={(src) => set({ src })} />}
    </>
  );
}


const FIELD_LABELS: Record<string, string> = {
  name: "Name", email: "Email", phone: "Phone", message: "Message (long)", text: "Short answer", choice: "Choose one (dropdown)", multi: "Pick several (tick boxes)",
  checkbox: "Tick box (yes/no)", number: "Number", date: "Date", time: "Time", rating: "Star rating (1–5)",
  step: "— Next step starts here —",
};

/** A contact form: its fields, button and thank-you message. Messages go to the host's inbox. */
function FormFields({ node }: { node: FormNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const fields = (next: FormField[]) => setProps(node.id, { fields: tidyFormFields(next) });
  const edit = (i: number, patch: Partial<FormField>) => fields(p.fields.map((f, k) => (k === i ? { ...f, ...patch } : f)));
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= p.fields.length) return;
    const next = [...p.fields];
    [next[i], next[j]] = [next[j]!, next[i]!];
    fields(next);
  };
  const emails = p.fields.filter((f) => f.type === "email").length;
  const questions = p.fields.filter((f) => f.type !== "step").length;
  const steps = formSteps(p.fields).length;
  let q = 0;
  return (
    <>
      <TextField label="Form name (shown in your inbox)" value={p.title} onChange={(title) => setProps(node.id, { title })} />
      <h4 className="bs-subhead">Questions</h4>
      {steps > 1 && <p className="bs-hint" style={{ marginTop: 0 }}>{steps} steps: visitors see one at a time, with a progress bar, Back and Next.</p>}
      {p.fields.map((f, i) => (
        <div key={f.id} className={`bs-menu-item${f.type === "step" ? " bs-form-step" : ""}`}>
          <div className="bs-row">
            <TextField label={f.type === "step" ? "Step title (e.g. Your event)" : `Question ${++q}`} value={f.label} onChange={(label) => edit(i, { label })} />
            <div className="bs-actions" style={{ alignSelf: "flex-end" }}>
              <button type="button" title="Move up" onClick={() => move(i, -1)}>↑</button>
              <button type="button" title="Move down" onClick={() => move(i, 1)}>↓</button>
              <button type="button" title={f.type === "email" && emails === 1 ? "Forms need an email so you can reply" : "Remove"} className="is-danger"
                disabled={(f.type === "email" && emails === 1) || (f.type !== "step" && questions === 1)} onClick={() => fields(p.fields.filter((_, k) => k !== i))}>✕</button>
            </div>
          </div>
          {f.type !== "step" && <div className="bs-row">
            <SelectField label="Kind" value={f.type} options={FORM_FIELD_TYPES.map((t) => ({ value: t, label: FIELD_LABELS[t] ?? t }))}
              onChange={(type) => edit(i, { type, ...((type === "choice" || type === "multi") && !f.options?.length ? { options: ["Option 1", "Option 2"] } : {}) })} />
            <CheckField label="Required" checked={!!f.required} onChange={(required) => edit(i, { required })} />
          </div>}
          {f.type === "multi" && f.required && <p className="bs-hint" style={{ margin: 0 }}>Required: they must tick at least one.</p>}
          {(f.type === "choice" || f.type === "multi") && (
            <TextField label="Choices (one per line)" multiline value={(f.options ?? []).join("\n")}
              onChange={(v) => edit(i, { options: v.split("\n").map((o) => o.trim()).filter(Boolean).slice(0, 20) })} />
          )}
          {f.type !== "step" && <ShowIfField fields={p.fields} index={i} onChange={(showIf) => edit(i, { showIf })} />}
        </div>
      ))}
      {p.fields.length < 25 && (
        <div className="bs-row">
          <button type="button" className="bs-btn" onClick={() => fields([...p.fields, { id: createId("q"), label: "Your question", type: "text" }])}>＋ Add a question</button>
          <button type="button" className="bs-btn" title="Split the form: the questions after this come on the next step"
            onClick={() => fields([...p.fields, { id: createId("step"), label: `Step ${steps + 1}`, type: "step" }])}>＋ Add a step break</button>
        </div>
      )}
      <h4 className="bs-subhead">After they press send</h4>
      <TextField label="Button text" value={p.button} onChange={(button) => setProps(node.id, { button })} />
      <TextField label="Thank-you message" multiline value={p.success} onChange={(success) => setProps(node.id, { success })} />
      <p className="bs-hint" style={{ marginTop: 0 }}>Messages arrive in your inbox, and you get an email. A hidden trap catches spam bots.</p>
    </>
  );
}


/** A slider: the cards inside in one row that swipes sideways, a few at a time, with arrows. */
function SliderFields({ node }: { node: ContainerNode }) {
  const setProps = useEditor((s) => s.setProps);
  const sl = node.props.slider;
  if (node.children.length < 2 && !sl) return null;
  return (
    <>
      <CheckField label="↔ Slider: swipe sideways through the blocks inside (cards)" checked={!!sl}
        onChange={(on) => setProps(node.id, { slider: on ? { perView: Math.min(3, Math.max(1, node.children.length - 1)), arrows: true } : undefined })} />
      {sl && (
        <>
          <div className="bs-row">
            <SelectField label="How many show at once" value={sl.perView} onChange={(perView) => setProps(node.id, { slider: { ...sl, perView } })}
              options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))} />
            <CheckField label="Arrow buttons" checked={sl.arrows} onChange={(arrows) => setProps(node.id, { slider: { ...sl, arrows } })} />
          </div>
          <p className="bs-hint" style={{ marginTop: 0 }}>
            {node.children.length <= sl.perView
              ? `Add more blocks inside: with ${node.children.length}, they all fit, so there's nothing to slide.`
              : "Visitors swipe (or use the arrows) to see the rest; on phones about one shows at a time. Scroll sideways here to edit the others."}
          </p>
        </>
      )}
    </>
  );
}

/** Tabs: each block inside the section is one tab, with its name; visitors see one at a time. */
function TabsFields({ node }: { node: ContainerNode }) {
  const doc = useEditor((s) => s.doc);
  const setProps = useEditor((s) => s.setProps);
  if (node.children.length < 2 && !node.props.tabs) return null;
  const tabs = node.props.tabs;
  // A tab's suggested name: the first heading inside its block
  const suggest = (id: string, i: number): string => {
    const find = (nid: string): string | undefined => {
      const n = doc.nodes[nid];
      if (!n) return undefined;
      if (n.type === "heading") return n.props.text;
      for (const c of n.children) { const t = find(c); if (t) return t; }
      return undefined;
    };
    return (find(id) ?? `Tab ${i + 1}`).slice(0, 40);
  };
  const labels = node.children.map((id, i) => tabs?.labels[i] ?? suggest(id, i));
  return (
    <>
      <CheckField label="🗂 Show as tabs (each block inside is one tab)" checked={!!tabs}
        onChange={(on) => setProps(node.id, { tabs: on ? { labels: node.children.map((id, i) => suggest(id, i)).slice(0, 12) } : undefined })} />
      {tabs && (
        <div className="bs-menu-sub">
          {node.children.length > 12 && <p className="bs-pagelock-warn">Tabs show the first 12 blocks only.</p>}
          {labels.slice(0, 12).map((label, i) => (
            <TextField key={node.children[i]} label={`Tab ${i + 1}`} value={label}
              onChange={(v) => setProps(node.id, { tabs: { ...tabs, labels: labels.slice(0, 12).map((l, k) => (k === i ? v.slice(0, 40) : l)) } })} />
          ))}
          <SelectField label="Look" value={tabs.look ?? "underline"} options={[{ value: "underline", label: "Underlined" }, { value: "pills", label: "Pills" }]}
            onChange={(look) => setProps(node.id, { tabs: { ...tabs, labels, look } })} />
          <p className="bs-hint">Here you see every tab, one under the other, to edit them. Try them in Preview. To add a tab, add a block (or a section) inside this one.</p>
        </div>
      )}
    </>
  );
}

/** One click: every photo in this section enlarges when tapped (or none does). */
function SectionLightbox({ node }: { node: ContainerNode }) {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const photos: string[] = [];
  const walk = (id: string) => { const n = doc.nodes[id]; if (!n) return; if (n.type === "image") photos.push(id); n.children.forEach(walk); };
  node.children.forEach(walk);
  if (photos.length < 2) return null;
  const on = photos.every((id) => { const n = doc.nodes[id]; return n?.type === "image" && !!n.props.lightbox; });
  const set = (value: boolean) => commit((d) => {
    const nodes = { ...d.nodes };
    for (const id of photos) { const n = nodes[id]; if (n?.type === "image") nodes[id] = { ...n, props: { ...n.props, lightbox: value || undefined } }; }
    return { ...d, nodes };
  });
  return <CheckField label={`🔍 Visitors can enlarge the ${photos.length} photos in this section (and swipe through them)`} checked={on} onChange={set} />;
}

/** "Show only if": a question asked only when an earlier choice or tick box has a certain answer. */
function ShowIfField({ fields, index, onChange }: { fields: FormField[]; index: number; onChange: (showIf: FormField["showIf"]) => void }) {
  const f = fields[index]!;
  const sources = conditionSources(fields, index);
  if (!sources.length) return null;
  const src = sources.find((x) => x.id === f.showIf?.field);
  return (
    <div className="bs-row">
      <label className="bs-field"><span className="bs-field-label">Ask this</span>
        <select className="bs-input" value={f.showIf?.field ?? ""} onChange={(e) => {
          const s = sources.find((x) => x.id === e.target.value);
          onChange(s ? { field: s.id, equals: triggerAnswers(s)[0]! } : undefined);
        }}>
          <option value="">Always</option>
          {sources.map((x) => <option key={x.id} value={x.id}>Only if “{x.label.slice(0, 30)}” is…</option>)}
        </select>
      </label>
      {src && (
        <label className="bs-field"><span className="bs-field-label">Answer</span>
          <select className="bs-input" value={f.showIf?.equals ?? ""} onChange={(e) => onChange({ field: src.id, equals: e.target.value })}>
            {triggerAnswers(src).map((a) => <option key={a} value={a}>{src.type === "checkbox" ? "Ticked" : a}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

/** Home-page sections can show on every page (e.g. a shared footer). */
function EveryPage({ node }: { node: ContainerNode }) {
  const doc = useEditor((s) => s.doc);
  const setProps = useEditor((s) => s.setProps);
  const home = doc.pages[0];
  if (!home || findParentId(doc, node.id) !== home.rootId || node.props.popup) return null;
  return (
    <SelectField label="Show on every page" value={node.props.everyPage ?? "no"}
      options={[{ value: "no", label: "No, just Home" }, { value: "bottom", label: "Yes, at the bottom (a shared footer)" }, { value: "top", label: "Yes, at the top" }]}
      onChange={(v) => setProps(node.id, { everyPage: v === "no" ? undefined : (v as "top" | "bottom") })} />
  );
}

/** A page's address: saved when you finish typing; links to the page (and its sub-pages) follow. */
function PathField({ pageId, path }: { pageId: string; path: string }) {
  const commit = useEditor((s) => s.commit);
  const [draft, setDraft] = useState(path);
  const [focused, setFocused] = useState(false);
  const save = () => {
    const wanted = "/" + draft.trim().toLowerCase().replace(/^\/+/, "").replace(/[^a-z0-9/_-]+/g, "-").replace(/\/+$/, "");
    if (wanted !== path && wanted !== "/") commit((d) => changePath(d, pageId, wanted));
    else setDraft(path);
  };
  return (
    <label className="bs-field">
      <span className="bs-field-label">Address</span>
      <input className="bs-input" value={focused ? draft : path} onFocus={() => { setDraft(path); setFocused(true); }}
        onChange={(e) => setDraft(e.target.value)} onBlur={() => { setFocused(false); save(); }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
      <span className="bs-hint" style={{ margin: 0 }}>Links to this page update automatically.</span>
    </label>
  );
}

/** Which site text style a heading or text uses; a note when it has its own changes, to go back to the style. */
function TextStyleField({ node }: { node: DesignNode }) {
  const commit = useEditor((s) => s.commit);
  const setStyleOpen = useEditor((s) => s.setStyleOpen);
  const key = node.style.textStyle;
  const own = key && hasOwnTextSettings(node);
  const choose = (k: string) => commit((d) => ({
    ...d,
    nodes: { ...d.nodes, [node.id]: { ...node, style: k === "none" ? (() => { const { textStyle: _t, ...rest } = node.style; return rest; })() : { ...resetToTextStyle(node.style), textStyle: k as TextStyleKey } } as DesignNode },
  }));
  return (
    <>
      <SelectField label="Text style" value={key ?? "none"}
        options={[{ value: "none", label: "None (set here)" }, ...TEXT_STYLE_KEYS.map((k) => ({ value: k, label: TEXT_STYLE_LABELS[k] }))]}
        onChange={choose} />
      {own && (
        <p className="bs-hint" style={{ marginTop: 0 }}>
          Has its own size or weight on top of {TEXT_STYLE_LABELS[key]}.{" "}
          <button type="button" className="bs-link-btn" style={{ display: "inline" }} onClick={() => choose(key)}>Reset to the style</button>
        </p>
      )}
      {key && !own && <p className="bs-hint" style={{ marginTop: 0 }}>Change {TEXT_STYLE_LABELS[key]} for the whole site in <button type="button" className="bs-link-btn" style={{ display: "inline" }} onClick={() => setStyleOpen(true)}>🎨 Style → Text styles</button>.</p>}
    </>
  );
}

/** An item page's address: the part before each item's name ("/team" → /team/alex-rivera). */
function ItemPathField({ pageId, path }: { pageId: string; path: string }) {
  const commit = useEditor((s) => s.commit);
  const base = path.replace(/\/:item$/, "");
  const [draft, setDraft] = useState(base);
  const save = () => {
    const wanted = "/" + draft.trim().toLowerCase().replace(/^\/+/, "").replace(/[^a-z0-9/_-]+/g, "-").replace(/\/+$/, "");
    if (wanted !== base && wanted !== "/") commit((d) => changePath(d, pageId, `${wanted}/:item`));
    else setDraft(base);
  };
  return (
    <label className="bs-field">
      <span className="bs-field-label">Items' addresses start with</span>
      <input className="bs-input" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
      <span className="bs-hint" style={{ margin: 0 }}>Each item is at {base}/&lt;its name&gt;. Links to items update automatically.</span>
    </label>
  );
}

/** Turns the selected block into a reusable component. */
function MakeComponent() {
  const makeComponentFromSelected = useEditor((s) => s.makeComponentFromSelected);
  const showDialog = useEditor((s) => s.showDialog);
  return (
    <button type="button" className="bs-btn bs-btn-small" title="Use it on many pages and change every copy at once"
      onClick={() => showDialog({ message: "Name this component (e.g. “Staff card” or “Opening hours”). You'll find it under Components on the left; change it once and every copy updates.",
        input: "My component", okLabel: "Make component", onOk: (name) => makeComponentFromSelected(name) })}>
      🧩 Make it a component
    </button>
  );
}

/** Saves a section to reuse on any page (Add section → Saved by you). */
function SaveSection({ id }: { id: string }) {
  const doc = useEditor((s) => s.doc);
  const saved = useEditor((s) => s.saved);
  const setSaved = useEditor((s) => s.setSaved);
  const showDialog = useEditor((s) => s.showDialog);
  const { onSaveSection } = useHost();
  const save = () =>
    showDialog({ message: "Name this section, to find it in Add section → Saved by you", input: "My section", okLabel: "Save it", onOk: async (name) => {
      const copied = copyFragment(doc, id);
      if (!copied) return;
      const fragment = expandCopies(doc, copied); // copies of components become ordinary blocks (it may be used in another design)
      try {
        const item = onSaveSection ? await onSaveSection(name.slice(0, 60), fragment) : newLocal(name.slice(0, 60), fragment);
        const next = [item, ...saved];
        setSaved(next);
        if (!onSaveSection) saveLocal(next);
        showDialog({ message: `Saved. Find "${item.name}" in Add section → Saved by you.` });
      } catch (e) {
        showDialog({ message: e instanceof Error ? e.message : "Couldn't save it" });
      }
    } });
  return <button type="button" className="bs-btn bs-btn-small" onClick={save}>★ Save as a section to reuse</button>;
}

/** Where the block sits across its section: left, center or right (Auto: as the section lines things up). */
function PositionField({ node, onChange }: { node: DesignNode; onChange: (place: Style["place"]) => void }) {
  const doc = useEditor((s) => s.doc);
  const parentId = findParentId(doc, node.id);
  const parent = parentId ? doc.nodes[parentId] : undefined;
  const row = parent?.type === "container" && parent.props.direction === "row";
  const current = node.style.place;
  const opts: [Style["place"], string, string][] = [[undefined, "Auto", "As its section lines things up"], ["start", "⇤ Left", "At the left"], ["center", "↔ Center", "In the middle"], ["end", "Right ⇥", "At the right"]];
  return (
    <Field label="Position">
      <div className="bs-segmented bs-position" role="group" aria-label="Position">
        {opts.map(([v, label, title]) => (
          <button key={label} type="button" className={current === v ? "is-on" : undefined} aria-pressed={current === v} title={title} onClick={() => onChange(v)}>{label}</button>
        ))}
      </div>
      {row && current && <span className="bs-hint" style={{ display: "block", marginTop: 4 }}>It's in a row of blocks side by side, so it moves to that end of the row.</span>}
    </Field>
  );
}
