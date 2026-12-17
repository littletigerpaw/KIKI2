import { renderToStaticMarkup } from "react-dom/server";
import { AUDIO_SCRIPT, DISMISS_SCRIPT, dismissKeys, FORM_SCRIPT, GATE_SCRIPT, LIGHTBOX_SCRIPT, SEARCH_SCRIPT, hasLightbox, hasSearch, searchIndexJson, MOTION_SCRIPT, POPUP_SCRIPT, SCHEDULE_SCRIPT, WIDGETS_SCRIPT, hasGated, scheduleCss, scheduleJson, hasMotion, hasWidgets, tiltIds, RenderNode, shared, hasAutoPopups, pageMusic, responsiveCss, CONTACT_CSS, ContactButtons, hasContactButtons } from "@kiki-studio/renderer";
import { designFontsHref, fillCard, findCollection, itemBase, itemSlugs, itemValues, safeFont, type DesignDocument } from "@kiki-studio/schema";

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Builds ONE self-contained HTML file for the whole site.
 * Every page is included; a tiny script shows the page matching the URL hash,
 * so a button linking to "#/about" opens the page whose path is "/about".
 */
export function exportHtml(doc: DesignDocument): string {
  const draw = (page: DesignDocument["pages"][number], view: DesignDocument, path: string) => {
    const body = renderToStaticMarkup(
      <>
        {shared(view, page.id, "top").map((id) => <RenderNode key={id} id={id} doc={view} />)}
        <RenderNode id={page.rootId} doc={view} />
        {shared(view, page.id, "bottom").map((id) => <RenderNode key={id} id={id} doc={view} />)}
      </>,
    );
    return `<main data-bs-page="${escapeHtml(path)}" hidden>${body}</main>`;
  };
  const pages = doc.pages
    .flatMap((page) => {
      // An item page becomes one page per item ("/team/alex-rivera"…)
      const col = page.collection ? findCollection(doc, page.collection) : undefined;
      // A password-protected page can't be protected in a plain file, so its blocks are left out
      if (page.lock && page.path !== "/" && !page.collection) {
        return [`<main data-bs-page="${escapeHtml(page.path)}" hidden><div style="max-width:420px;margin:120px auto;padding:0 24px;text-align:center"><h1>🔒 ${escapeHtml(page.name)}</h1><p>This page is private.</p></div></main>`];
      }
      if (!page.collection) return [draw(page, doc, page.path)];
      if (!col) return [];
      const slugs = itemSlugs(col);
      return col.items.map((it) => draw(page, { ...doc, nodes: fillCard(doc.nodes, page.rootId, { values: itemValues(doc, col, it) }) }, `${itemBase(page)}/${slugs.get(it.id)}`));
    })
    .join("\n");

  const firstPath = JSON.stringify(doc.pages[0]?.path ?? "/");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="KIKI Studio">
<title>${escapeHtml(doc.pages[0]?.seo?.title || doc.name)}</title>
${doc.pages[0]?.seo?.description ? `<meta name="description" content="${escapeHtml(doc.pages[0].seo.description)}">` : ""}
${designFontsHref(doc) ? `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="${escapeHtml(designFontsHref(doc))}">` : ""}
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; font-family: ${safeFont(doc.theme.fontFamily)}; }
  main { container-type: inline-size; container-name: ks; }
  ${responsiveCss(doc)}
  ${scheduleCss(doc)}
</style>
${dismissKeys(doc).length ? `<style>${dismissKeys(doc).map((k) => `html.ksd-${k} [data-ks-dismiss="${k}"]{display:none!important}`).join("")}</style><script data-ks-dismiss-keys="${escapeHtml(JSON.stringify(dismissKeys(doc)))}">${DISMISS_SCRIPT}</script>` : ""}
${scheduleCss(doc) ? `<script data-ks-when="${escapeHtml(scheduleJson(doc))}">${SCHEDULE_SCRIPT}</script>` : ""}
</head>
<body>
${loader(doc)}
${pages}
${hasContactButtons(doc) ? `<style>${CONTACT_CSS}</style><div style="container:ks/inline-size">${renderToStaticMarkup(<ContactButtons doc={doc} />)}</div>` : ""}
${hasGated(doc) ? `<script>${GATE_SCRIPT}</script>` : ""}
${hasLightbox(doc) ? `<script>${LIGHTBOX_SCRIPT}</script>` : ""}
${hasSearch(doc) ? `<script type="application/json" data-ks-search-index>${searchIndexJson(doc)}</script><script>${SEARCH_SCRIPT}</script>` : ""}
${hasAutoPopups(doc) ? `<script>${POPUP_SCRIPT}</script>` : ""}
${audio(doc)}
${Object.values(doc.nodes).some((n) => n.type === "form") ? `<script>${FORM_SCRIPT}</script>` : ""}
${hasWidgets(doc) ? `<script>${WIDGETS_SCRIPT}</script>` : ""}
${hasMotion(doc) ? `<div hidden data-ks-tilt='${JSON.stringify(tiltIds(doc))}'></div><script>${MOTION_SCRIPT}</script>` : ""}
<script>
  (function () {
    var pages = document.querySelectorAll("[data-bs-page]"), last = "";
    function show() {
      // "Back to top" (#ks-top) scrolls up and stays on this page
      if (location.hash === "#ks-top") { history.replaceState(null, "", last || location.pathname); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      last = location.hash;
      var parts = location.hash.replace(/^#/, "").split("#");
      var path = parts[0] || ${firstPath};
      var anchor = parts[1];
      var found = false;
      pages.forEach(function (p) {
        var match = p.getAttribute("data-bs-page") === path;
        p.hidden = !match;
        if (match) found = true;
      });
      if (!found && pages[0]) pages[0].hidden = false;
      // "#/services#prices": scroll to that section once the page shows
      var target = anchor && document.getElementById(anchor);
      if (target) setTimeout(function () { target.scrollIntoView({ behavior: "smooth", block: "start" }); }, 0);
      else window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", show);
    show();
  })();
</script>
</body>
</html>
`;
}

/** Music (the first page's) and sound effects, if the design has them. */
function audio(doc: DesignDocument): string {
  const first = doc.pages[0];
  const music = first ? pageMusic(doc, first.id) : null;
  const sounds = doc.theme.sounds && (doc.theme.sounds.click || doc.theme.sounds.hover || doc.theme.sounds.popup) ? doc.theme.sounds : null;
  if (!music && !sounds) return "";
  const m = doc.theme.music;
  const cfg = escapeHtml(JSON.stringify({ music: music ? { src: music, volume: m?.volume ?? 40, loop: m?.loop ?? true, start: m?.start ?? "tap" } : null, sounds }));
  return `<div hidden data-ks-audio="${cfg}"></div><button type="button" class="ksa-btn"${music ? " data-music" : ""} data-on="0" aria-pressed="false" aria-label="Turn sound on"><span class="ksa-icon" aria-hidden="true">${music ? "♪" : "🔊"}</span><i></i><i></i><i></i></button><script>${AUDIO_SCRIPT}</script>`;
}

/** The loading bar or splash screen, if the design has one. */
function loader(doc: DesignDocument): string {
  const color = doc.theme.primaryColor.replace(/[^#a-zA-Z0-9(),.% ]/g, "");
  if (doc.theme.loader === "bar") return `<div class="ksl-bar" style="background:${color}" aria-hidden="true"></div>`;
  if (doc.theme.loader === "splash") {
    return `<div class="ksl-splash" aria-hidden="true"><span style="color:${color}">${escapeHtml(doc.name)}</span><i style="background:${color}"></i></div>`;
  }
  return "";
}

/** The design document as pretty JSON (the project file). */
export function exportJson(doc: DesignDocument): string {
  return JSON.stringify(doc, null, 2);
}

/** Makes a safe file name from a project name. */
export function fileNameFor(doc: DesignDocument, extension: string): string {
  const base = doc.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "kiki-studio-project";
  return `${base}.${extension}`;
}
