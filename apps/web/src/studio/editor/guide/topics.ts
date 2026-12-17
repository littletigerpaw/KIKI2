/**
 * The Studio Guide's answers: one topic per thing people want to do, written as short steps with the exact names
 * of Studio's buttons. `words` are the ways people ask (matched loosely, see match.ts); `blocks` are block types
 * the topic is about (a question like "how do I change this?" goes to the selected block's topic); `actions` are
 * "Show me" buttons (ids in Guide.tsx's ACTIONS); `next` suggests where to go after.
 */
export interface GuideTopic {
  id: string;
  title: string;
  words: string[];
  blocks?: string[];
  steps: string[];
  tip?: string;
  actions?: [id: string, label: string][];
  next?: string[];
}

export const TOPICS: GuideTopic[] = [
  {
    id: "first-site", title: "Build my site, step by step",
    words: ["build my site", "get started", "start", "new here", "beginner", "first time", "how does this work", "where do i begin", "create my website", "build a website", "tutorial", "overview", "everything"],
    steps: [
      "Pick a **template** for your kind of business (or rebuild your old site from screenshots).",
      "Change the words: **double-click** any text on the page and type.",
      "Swap the photos: click a photo, then **Upload** or **🖼 Library**.",
      "Make it yours: **🎨 Style** sets your colors and fonts for every page.",
      "Add what's missing: **＋ Add section** for ready-made sections, **＋ Page** for new pages.",
      "Check it on a phone: click **Mobile** at the top.",
      "Click **✓ Check** and fix anything red.",
      "Press **Publish**. Your site is live!",
    ],
    actions: [["templates", "Choose a template"], ["style", "Open Style"]],
    next: ["edit-text", "photos", "colors", "publish"],
  },
  {
    id: "template", title: "Start from a template",
    words: ["template", "templates", "theme", "design", "start over", "different design", "change the whole design", "layout ideas", "starter"],
    steps: [
      "Press **⌘K** (Ctrl+K on Windows) and choose **Start from a template**.",
      "Pick your industry on the left, then click a design to use it.",
      "It replaces your whole design, so Studio asks first. **⌘Z** brings the old one back.",
    ],
    tip: "Templates come with pages, words and photos: replace them with your own.",
    actions: [["templates", "Open templates"]],
    next: ["edit-text", "colors"],
  },
  {
    id: "rebuild", title: "Rebuild my old website",
    words: ["old website", "old site", "existing site", "move my site", "copy my site", "import", "migrate", "screenshots", "wix", "squarespace", "wordpress", "godaddy"],
    steps: [
      "Take screenshots of your old site's pages (up to 5).",
      "Press **⌘K** and choose **Rebuild my old website from screenshots**.",
      "Drop the screenshots in (and paste the old site's words if you like).",
      "Look at the preview, then use it. Studio builds matching pages in a similar look.",
    ],
    tip: "Nothing is copied from the old site itself, only what's in your screenshots and words.",
    actions: [["command", "Open ⌘K"]],
    next: ["edit-text", "photos"],
  },
  {
    id: "edit-text", title: "Change words on the page",
    words: ["text", "words", "change text", "edit text", "write", "type", "heading", "title", "paragraph", "wording", "typo", "spelling", "rename", "headline"],
    blocks: ["heading", "text"],
    steps: [
      "**Double-click** the words on the page and type.",
      "Click anywhere else (or press **Esc**) when you're done.",
      "To change size, color or font, click the text once and use **Style** on the right.",
    ],
    tip: "✨ AI writing help (on the right) can suggest headlines or make text shorter or friendlier.",
    next: ["text-styles", "find-replace"],
  },
  {
    id: "photos", title: "Add or change a photo",
    words: ["photo", "photos", "picture", "pictures", "image", "images", "pic", "logo", "upload", "replace photo", "crop", "gallery", "change picture"],
    blocks: ["image"],
    steps: [
      "Click the photo on the page.",
      "On the right, click **Upload** to add a new one, or **🖼 Library** to reuse one you uploaded before.",
      "Choose a **shape** (square, circle, wide…) and tap the photo preview to set the part that stays in view.",
      "Write a **description** of what the photo shows (for Google and blind visitors).",
    ],
    tip: "To add a new photo, drag **Image** from BLOCKS onto the page.",
    actions: [["media", "Open the Media library"]],
    next: ["alt-text", "lightbox", "add-block"],
  },
  {
    id: "alt-text", title: "Photo descriptions (alt text)",
    words: ["alt text", "alt", "description", "describe photo", "accessibility", "blind", "screen reader", "image description"],
    blocks: ["image"],
    steps: [
      "Click the photo.",
      "On the right, fill in **Description**: what the photo shows, e.g. \"Two baristas pouring latte art\".",
      "Or click **✨ Write it for me**.",
      "If it's only decoration, tick **Decorative only** instead.",
    ],
    next: ["check"],
  },
  {
    id: "add-block", title: "Add a block (text, button, photo, video…)",
    words: ["add", "add block", "insert", "new block", "add text", "add button", "add something", "drag", "element", "widget", "add image", "add heading"],
    steps: [
      "Find the block in **BLOCKS** on the left (Heading, Text, Button, Image, Video…).",
      "**Drag** it onto the page: a blue line shows where it will go.",
      "Or click a section first, then click the block to add it there.",
    ],
    tip: "For a whole ready-made part of a page, use **＋ Add section** instead.",
    next: ["sections", "move-blocks"],
  },
  {
    id: "move-blocks", title: "Move, copy or delete a block",
    words: ["move", "reorder", "drag", "up", "down", "copy", "duplicate", "paste", "delete", "remove", "get rid of", "rearrange", "swap", "delete section", "remove section"],
    steps: [
      "Click the block.",
      "Drag it to a new spot, or use **↑ ↓** at the top of the settings on the right.",
      "**⧉** duplicates it, **⎘** copies it (paste with **⌘V**, even on another page), **✕** deletes it.",
      "Made a mistake? **⌘Z** undoes it.",
    ],
    next: ["multi-select", "undo"],
  },
  {
    id: "multi-select", title: "Select several blocks at once (and group them)",
    words: ["select several", "select multiple", "multiple blocks", "several blocks", "select all", "shift click", "group", "grouping", "ungroup", "group blocks", "put side by side", "side by side", "wrap in a section", "many blocks at once", "at the same time", "same color for all"],
    steps: [
      "Click the first block, then **shift-click** (or **⌘-click**) the others, on the page or in **Layers**. They're all outlined.",
      "The settings on the right show **N blocks selected**: **⧉** duplicates them all, **⎘** copies them (paste with **⌘V**), **✕** deletes them.",
      "**⬌ Group side by side** or **⬍ Group in a column** puts them in a new section (they have to be in the same section first).",
      "**Style (all of them)** changes their text color, background, alignment, padding, corners or hiding on phones together, in one undo step.",
      "To take a section apart again, select it and click **⇱** (Ungroup) at the top of its settings. Shift-click a selected block to take it out; **Esc** clears.",
    ],
    tip: "Copied a style with 🖌? With several blocks selected, Paste the copied style puts it on all of them.",
    next: ["move-blocks", "copy-style"],
  },
  {
    id: "sections", title: "Add a ready-made section",
    words: ["section", "sections", "add section", "ready made", "prebuilt", "block of content", "testimonials", "pricing table", "about section", "gallery section", "team section", "hero", "banner"],
    steps: [
      "Click **＋ Add section** (top left).",
      "Pick a category: Header, Intro, About, Services, Gallery, Social proof, Pricing, Contact, Footer…",
      "Click one: it's added in your site's colors after the section you selected.",
      "Then change its words and photos.",
    ],
    tip: "Made a section you love? Select it and click **★ Save as a section to reuse**.",
    actions: [["sections", "Open Add section"]],
    next: ["section-style", "edit-text"],
  },
  {
    id: "section-style", title: "Section background, spacing and layout",
    words: ["background", "background color", "background photo", "spacing", "padding", "margin", "columns", "side by side", "row", "column", "layout", "gradient", "align", "center", "gap"],
    blocks: ["container"],
    steps: [
      "Click an empty part of the section (or pick it in **Layers**).",
      "**Direction**: side by side (row) or one under another (column).",
      "**Style** on the right: background color, photo or gradient, padding (space inside) and corners.",
      "**Gap** sets the space between the blocks inside.",
    ],
    next: ["section-video", "section-edges"],
  },
  {
    id: "section-video", title: "A video playing behind a section",
    words: ["background video", "video background", "moving background", "video behind", "looping video", "hero video", "animated background", "video behind text"],
    blocks: ["container"],
    steps: [
      "Click an empty part of the section (or pick it in **Layers**).",
      "On the right under **Style**, find **Moving background (video)** and click **Upload a video** (MP4 or WebM, a short silent loop under 30 MB), or paste a link to a video file.",
      "Add a **background photo** too: it shows while the video loads, on phones and for people who turn off motion.",
      "Use **Darken the photo** so the words on top stay readable. Tick **Play on phones too** only if you want phones to play it.",
    ],
    tip: "For a YouTube or Vimeo video people can watch with sound, use the Video block instead.",
    next: ["section-edges", "section-style"],
  },
  {
    id: "section-edges", title: "Wavy, curved or slanted section edges",
    words: ["wave", "wavy", "curve", "curved", "slant", "slanted", "angled", "diagonal", "zigzag", "drips", "shape divider", "section divider", "edges", "edge", "arch", "torn edge", "shaped section", "curved bottom", "curved top", "slanted section", "wavy section", "curved section", "angled section", "wave bottom"],
    blocks: ["container"],
    steps: [
      "Click an empty part of the section.",
      "On the right under **Style**, find **Edges** and pick a shape for the **Top edge** or **Bottom edge**: Wave, Layered waves, Curve, Arch, Slant, Point, Zigzag or Drips.",
      "Set its **Height**, tick **Mirror** to flip it left to right.",
      "The shape is painted in the color of the section next to it, so this section looks shaped. If it doesn't match, pick the **Color it cuts into**.",
    ],
    tip: "Studio adds room inside the section so your blocks don't sit on the shape.",
    next: ["section-video", "section-style"],
  },
  {
    id: "add-page", title: "Add a page",
    words: ["page", "pages", "add page", "new page", "another page", "create page", "about page", "contact page", "services page"],
    steps: [
      "Click **＋ Page** in the toolbar.",
      "Pick a ready-made page (About, Services, Pricing, Contact, FAQ…) or **Blank**.",
      "Or describe the page you want and let ✨ AI plan and write it.",
      "Add it to your menu: open **🗺 Map** and click **Update menus to match**.",
    ],
    actions: [["pages", "Add a page"], ["map", "Open the site map"]],
    next: ["menu", "site-map"],
  },
  {
    id: "site-map", title: "Reorder, rename or delete pages",
    words: ["site map", "sitemap", "reorder pages", "rename page", "delete page", "remove page", "page order", "order of pages", "rearrange pages", "subpage", "nest", "duplicate page"],
    steps: [
      "Click **🗺 Map** in the toolbar.",
      "Drag a page to reorder it, or onto another page to put it under it.",
      "Use a page's buttons to rename, change its address, duplicate or delete it.",
      "**Update menus to match** updates your menus to the new order.",
    ],
    actions: [["map", "Open the site map"]],
    next: ["menu", "page-address"],
  },
  {
    id: "page-address", title: "Change a page's address (URL)",
    words: ["address", "url", "link", "slug", "web address of page", "change url", "redirect", "redirects", "old link", "broken link"],
    steps: [
      "Click an empty spot outside the page (so nothing is selected) to see **This page** on the right.",
      "Change **Address** and press Enter. Every link on your site follows.",
      "Studio adds a redirect from the old address by itself, so old links keep working.",
      "See or add redirects in **Redirects and Not found** (same panel).",
    ],
    actions: [["project", "Show page settings"]],
    next: ["google"],
  },
  {
    id: "menu", title: "Edit the menu",
    words: ["menu", "navigation", "nav", "header", "menu links", "dropdown", "drop down", "hamburger", "logo in menu", "menu button", "navigation links", "nav links"],
    blocks: ["menu"],
    steps: [
      "Click the menu at the top of the page.",
      "On the right: edit the links, drag their order, add drop-downs.",
      "Change the name or logo, the button (e.g. Book now) and the look (classic, centered, pill…).",
      "**Update menus to match** (in **🗺 Map**) fills the menu from your pages.",
    ],
    actions: [["map", "Open the site map"]],
    next: ["add-page"],
  },
  {
    id: "colors", title: "Change the colors",
    words: ["color", "colors", "colour", "colours", "brand color", "palette", "theme color", "dark mode", "change colors", "color scheme", "look"],
    steps: [
      "Click **🎨 Style** in the toolbar.",
      "Click a **color style** to restyle every page at once (text stays readable).",
      "Or set your **brand color** to make styles from it. **Shuffle** tries ideas.",
      "To color one block: click it and pick a color under **Style** on the right.",
    ],
    actions: [["style", "Open Style"]],
    next: ["fonts", "swatches"],
  },
  {
    id: "fonts", title: "Change the fonts",
    words: ["font", "fonts", "typeface", "lettering", "text style", "font style", "handwriting font", "heading font", "headings font"],
    steps: [
      "Click **🎨 Style** in the toolbar.",
      "Pick a **font pairing** (headings and text together), or choose the main font and the headings font yourself.",
      "For one block's font: click it and use **Font** on the right.",
    ],
    actions: [["style", "Open Style"]],
    next: ["text-styles", "colors"],
  },
  {
    id: "swatches", title: "Your site colors (swatches)",
    words: ["swatch", "swatches", "your colors", "same color everywhere", "brand colors", "reuse a color", "color everywhere"],
    steps: [
      "Click **🎨 Style** and find **Your colors**.",
      "Change Brand, Background, Text… and every block using that color changes too.",
      "**✨ Link colors** connects the colors already on your pages to these.",
      "Every color picker shows your colors at the top.",
    ],
    actions: [["style", "Open Style"]],
    next: ["colors"],
  },
  {
    id: "text-styles", title: "Text sizes for the whole site",
    words: ["text size", "font size", "bigger text", "smaller text", "typography", "heading size", "type scale", "text styles", "too big", "too small"],
    steps: [
      "Click **🎨 Style** and find **Text styles**.",
      "Pick a type scale (Compact, Balanced, Dramatic, Editorial), or change each style's size.",
      "**✨ Tidy up typography** gives every heading and text the right style.",
      "For one block: click it and change **Size** on the right.",
    ],
    actions: [["style", "Open Style"]],
    next: ["phones"],
  },
  {
    id: "copy-style", title: "Copy a block's look to others",
    words: ["copy style", "paste style", "same look", "match", "format painter", "make them all the same", "consistent", "all buttons"],
    steps: [
      "Click the block whose look you like and click **🖌** (or **⌥⌘C**).",
      "Click another block and choose **Paste here** (or **⌥⌘V**).",
      "Or **All N buttons on this page / on the site** to match them all at once.",
    ],
    next: ["buttons"],
  },
  {
    id: "buttons", title: "Buttons and links",
    words: ["button", "buttons", "link", "links", "call to action", "cta", "book now button", "button link", "where button goes", "phone link", "email link"],
    blocks: ["button"],
    steps: [
      "Click the button.",
      "On the right, change **Label** (its words) and **Goes to**: a page, a section of a page, a web address, an email or a phone number.",
      "Pick its look: solid, outline, soft, ghost, gradient or link; its shape and size.",
    ],
    tip: "A button can also open a pop-up, or a **🍪 Cookie settings** link.",
    next: ["copy-style", "popups"],
  },
  {
    id: "phones", title: "Make it look good on phones",
    words: ["phone", "phones", "mobile", "cellphone", "iphone", "android", "tablet", "responsive", "small screen", "looks wrong on phone", "mobile view", "stack"],
    steps: [
      "Click **Mobile** at the top to see the page as a phone.",
      "Click a block that looks wrong and open **Phones** on the right.",
      "Change its size, spacing or alignment just for phones, or **Hide on phones**.",
      "For side-by-side blocks: click the section and tick **Stack items on phones**.",
    ],
    actions: [["mobile", "Show the phone view"]],
    next: ["check"],
  },
  {
    id: "forms", title: "Add a contact form",
    words: ["form", "contact form", "contact", "enquiry", "inquiry", "booking request", "quote form", "sign up form", "get messages", "questions form", "send me a message", "message me", "messages from customers"],
    blocks: ["form"],
    steps: [
      "Drag **Contact form** from BLOCKS onto the page (or **＋ Add section** → Contact).",
      "Click it to edit the questions: name, email, phone, message, dropdowns, tick boxes, dates.",
      "Set the button words and the thank-you message.",
      "Messages arrive in your dashboard inbox, and you get an email.",
    ],
    actions: [["sections", "Open Add section"]],
    next: ["form-steps"],
  },
  {
    id: "form-steps", title: "Forms in steps, and questions that show for some answers",
    words: ["multi step", "steps", "long form", "conditional", "show if", "only if", "depends on answer", "progress bar form", "wizard"],
    blocks: ["form"],
    steps: [
      "Click the form.",
      "**＋ Add a step break** splits it: visitors see one step at a time, with Next and Back.",
      "On any question, **Ask this: Only if…** shows it only for a certain answer to an earlier question.",
    ],
    next: ["forms"],
  },
  {
    id: "lists", title: "Lists: team, services, menu items, testimonials",
    words: ["list", "lists", "team", "team members", "staff", "services list", "testimonials", "portfolio", "price list", "events", "cms", "collection", "database", "cards", "content"],
    blocks: ["collection"],
    steps: [
      "Click **🗂 Content (lists)** on the left.",
      "Create a list (Team members, Services, Testimonials…) and fill it in like a spreadsheet.",
      "Drag a **Collection list** block onto the page to show it as cards.",
      "Click any card to style them all; choose which field each part shows.",
    ],
    actions: [["content", "Open Content"]],
    next: ["item-pages"],
  },
  {
    id: "item-pages", title: "A page for each list item",
    words: ["item page", "page for each", "team member page", "profile page", "detail page", "read more"],
    steps: [
      "Open **🗂 Content (lists)** and pick the list.",
      "Click **Give each item its own page**: one page design for every item (e.g. /team/alex).",
      "Design that page once; each item fills it with its own words and photo.",
    ],
    actions: [["content", "Open Content"]],
  },
  {
    id: "widgets", title: "FAQ, slideshow, countdown, social links, search box",
    words: ["faq", "questions and answers", "slideshow", "carousel", "slider", "countdown", "timer", "social", "instagram", "facebook", "tiktok", "social links", "social icons", "search box", "search bar", "progress bar"],
    blocks: ["faq", "slideshow", "countdown", "social", "search", "progress"],
    steps: [
      "Find it in **BLOCKS** on the left: **FAQ**, **Slideshow**, **Countdown**, **Social links**, **Search box**, **Progress bar**.",
      "Drag it onto the page.",
      "Click it to fill it in on the right.",
    ],
    next: ["add-block"],
  },
  {
    id: "bullet-lists", title: "Lists with ticks, numbers or emoji (bullet points)",
    words: ["list in columns", "list in two columns", "list columns", "why choose us section", "list block", "bullet", "bullets", "bullet points", "bullet list", "bulleted list", "numbered list", "checklist", "check list", "tick list", "ticks", "checkmarks", "check marks", "what's included", "whats included", "why choose us", "list of features", "features list", "steps list", "points"],
    blocks: ["list"],
    steps: [
      "Drag **List** from BLOCKS onto the page, or **＋ Add section** → Services → **Why choose us** for a ready-made one.",
      "Click it; on the right, type **The list**, one line for each point. Paste a list from anywhere: its old bullets are left out.",
      "Pick the **Mark before each line** (ticks, dots, numbers, arrows, stars, hearts, crosses or your own emoji), a circle behind it and its color.",
      "Set 1–3 **Columns** and the space between lines. On phones it's always one column.",
    ],
    tip: "Numbers make a numbered list that screen readers announce as steps; every list is read as a real list.",
    next: ["edit-text"],
  },
  {
    id: "numbers", title: "Numbers that count up (stats)",
    words: ["count up", "counting numbers", "counter", "counters", "animated number", "animated numbers", "number counter", "stats", "statistics", "stat", "numbers", "big numbers", "happy clients", "years in business", "how many customers", "rating number", "numbers section", "add stats", "stats to my page", "stats section", "statistics section", "words under the number", "number label"],
    blocks: ["stat"],
    steps: [
      "Drag **Number** from BLOCKS onto the page, or **＋ Add section** → About → **Numbers** for a row of them.",
      "Click it; on the right, type **The number** the way it should look: 2,500+, $1.2M, 98%, 4.9★ or 10 years.",
      "Write the **Words under it** (Happy clients, Average rating…), then pick the look, size and color.",
      "On your site it counts up from 0 the first time visitors scroll to it. Try it in Preview.",
    ],
    tip: "People who turn off motion on their phone or computer just see the number. Search engines and screen readers always get the real number.",
    next: ["widgets"],
  },
  {
    id: "before-after", title: "Before and after photos (drag to compare)",
    words: ["before and after", "before after", "before/after", "compare two photos", "comparison slider", "makeover", "transformation", "renovation photos", "results photos", "slide to compare", "compare pictures", "compare photos", "compare two pictures", "makeover photos", "makeover slider", "photo comparison"],
    blocks: ["compare"],
    steps: [
      "Drag **Before / after** from BLOCKS onto the page, or **＋ Add section** → Gallery → **Before and after** for two side by side.",
      "Click it; on the right, upload the **Before photo** and the **After photo** (or pick them from 🖼 Library). Take both from the same spot so they line up.",
      "Say what each photo shows (✨ can write it), set the **labels** (or leave them blank), where the **handle starts** and the **shape**.",
      "In Preview, drag the handle. Visitors can also tab to it and use the arrow keys.",
    ],
    tip: "⇄ Swap the photos if they're the wrong way round.",
    next: ["photos", "widgets"],
  },
  {
    id: "table", title: "Opening hours, price lists and other tables",
    words: ["opening hours", "business hours", "hours", "open hours", "table", "price table", "price list table", "timetable", "schedule table", "class schedule", "comparison table", "compare plans", "rows and columns", "spreadsheet", "paste from excel", "google sheets"],
    blocks: ["table"],
    steps: [
      "Drag **Table** from BLOCKS onto the page, or **＋ Add section** → Contact → **Opening hours** (or Pricing → **Plans compared**).",
      "Click the table and type in the cells on the right. **＋ Row** and **＋ Column** add more, **↑ ↓** move rows, **✕** removes.",
      "Have it in Excel, Google Sheets or Numbers? Copy the cells, click **📋 Paste from a spreadsheet**, paste, **Use these cells**.",
      "Tick **First row is headings** / **First column is headings**, **Last column on the right** for prices, and pick a **Look** (lines, striped, boxes, plain).",
      "**Highlight today's row** lights up the row for today (Monday, Tue, Mon – Fri…) for each visitor. See it in Preview.",
    ],
    tip: "On phones a wide table scrolls sideways, so keep it to 3–4 columns if you can.",
    next: ["widgets", "phones"],
  },
  {
    id: "tabs", title: "Tabs (e.g. Breakfast · Lunch · Dinner)",
    words: ["tabs", "tab", "tabbed", "switch between", "categories", "menu by time"],
    steps: [
      "Put each tab's content in its own block inside one section (or **＋ Add section** → **Tabs: menu by time of day**).",
      "Click the section and tick **🗂 Show as tabs**.",
      "Name each tab and pick underlined or pills. Try it in **Preview**.",
    ],
    actions: [["sections", "Open Add section"]],
  },
  {
    id: "popups", title: "Pop-ups",
    words: ["popup", "pop up", "pop-up", "modal", "lightbox popup", "newsletter popup", "exit intent", "offer popup"],
    steps: [
      "Click **＋ Add section** → **Pop-ups** and pick one.",
      "Click it to choose when it opens: from a button, after some seconds, or when visitors are about to leave.",
      "To open it from a button: click the button and choose the pop-up in its settings.",
    ],
    actions: [["sections", "Open Add section"]],
  },
  {
    id: "announcement", title: "Announcement bar",
    words: ["announcement", "announcement bar", "top bar", "banner at top", "notice", "holiday hours", "sale banner", "close button"],
    steps: [
      "Click **＋ Add section** → **Header** → **Announcement bar (top of every page)**.",
      "Change its words and link.",
      "Visitors can close it with ✕ (**✕ Visitors can close it** on any section).",
    ],
    tip: "Add a **Schedule** so it only shows during your sale or holidays.",
    actions: [["sections", "Open Add section"]],
    next: ["schedule"],
  },
  {
    id: "schedule", title: "Show something only on certain dates or times",
    words: ["schedule", "dates", "only show", "holiday", "temporary", "happy hour", "weekends", "expire", "hide after", "seasonal", "timed", "only in december", "only during", "notice", "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december", "christmas", "summer", "winter"],
    steps: [
      "Click the block or section.",
      "On the right, find **Schedule** and click **🕒 Add a schedule**.",
      "Set dates, days and/or times (or a quick pick like Weekends). It switches by itself.",
    ],
  },
  {
    id: "lightbox", title: "Let visitors enlarge photos",
    words: ["enlarge", "zoom", "full screen", "lightbox", "click to enlarge", "bigger photo", "gallery viewer"],
    blocks: ["image"],
    steps: [
      "Click a photo and tick **🔍 Enlarge when tapped**.",
      "For a whole gallery: click the section and tick **🔍 Visitors can enlarge the N photos**.",
    ],
  },
  {
    id: "every-page", title: "Header or footer on every page",
    words: ["footer", "every page", "all pages", "shared", "same on every page", "header on all pages"],
    steps: [
      "Go to your **Home** page and click the section (e.g. your footer).",
      "Set **Show on every page** to top or bottom.",
    ],
    tip: "**＋ Add section** → **Footer** adds a footer that's on every page already.",
  },
  {
    id: "components", title: "Reuse a block on many pages",
    words: ["component", "components", "reuse", "reusable", "same block on many pages", "symbol", "global block"],
    steps: [
      "Click the block and choose **🧩 Make it a component**.",
      "Add copies from **Components** or **⌘K**.",
      "Edit the original once: every copy changes. Each copy can still have its own words and photos.",
    ],
  },
  {
    id: "live-blocks", title: "Booking, products, menu and reviews from KIKI",
    words: ["booking", "book", "appointments", "products", "shop", "store", "sell", "menu items", "reviews", "events", "dashboard data", "prices from dashboard", "live from kiki"],
    steps: [
      "Find **Live from KIKI** in the BLOCKS list on the left.",
      "Drag the one you need (booking, products, menu, reviews…) onto the page.",
      "It fills itself from your dashboard, so it's always up to date.",
    ],
    tip: "Or add a **Button** that goes to your booking page.",
  },
  {
    id: "languages", title: "Translate the site",
    words: ["language", "languages", "translate", "translation", "spanish", "french", "multilingual", "bilingual"],
    steps: [
      "Click **🌐** in the toolbar and add a language.",
      "**✨ Translate the rest** fills in the words, or switch to that language and type them.",
      "Visitors get addresses like /es/about.",
    ],
    actions: [["languages", "Open Languages"]],
  },
  {
    id: "check", title: "Check the site for problems",
    words: ["check", "problems", "errors", "issues", "broken", "accessibility", "hard to read", "contrast", "mistakes", "audit", "warnings"],
    steps: [
      "Click **✓ Check** in the toolbar.",
      "Click **Show me** on each item to jump to it.",
      "Fix the red ones before you publish; tips are optional.",
    ],
    actions: [["check", "Open Check"]],
    next: ["publish"],
  },
  {
    id: "preview", title: "See it as visitors will",
    words: ["preview", "test", "see my site", "try it", "view site", "how it looks", "visitor view", "what visitors see", "visitors will see"],
    steps: [
      "Click **Preview** in the toolbar to try the page inside Studio (buttons, tabs, forms, pop-ups work).",
      "**Preview ↗** at the very top opens the whole site in a new tab.",
      "Click **Preview** again to go back to editing.",
    ],
    actions: [["preview", "Preview now"]],
  },
  {
    id: "publish", title: "Publish (make it live)",
    words: ["publish", "go live", "make it live", "launch", "put it online", "publish my site", "not showing", "changes not showing", "changes arent showing", "isnt showing", "doesnt show", "visitors cant see", "update my site", "save"],
    steps: [
      "Click **✓ Check** first and fix anything red.",
      "Press **Publish** at the top right.",
      "Visitors see the new version right away. **View live site ↗** opens it.",
    ],
    tip: "Studio saves your work by itself, but visitors only see it after you Publish.",
    actions: [["check", "Open Check"]],
    next: ["domain", "google"],
  },
  {
    id: "domain", title: "Use my own domain",
    words: ["domain", "own domain", "custom domain", "web address", "url of my site", ".com", "dns", "godaddy domain", "namecheap", "connect domain", "kiki address", "instead of kiki", "my own address", ".com address"],
    steps: [
      "Click **← Dashboard** at the top left.",
      "Go to **Store settings** → **Web addresses**.",
      "Add your domain and copy the records it shows into your domain company's DNS settings.",
      "Your free KIKI address keeps working too.",
    ],
  },
  {
    id: "google", title: "Get found on Google",
    words: ["google", "seo", "search engine", "search engines", "ranking", "found on google", "meta", "title for google", "description for google", "bing"],
    steps: [
      "With nothing selected, open **This page** on the right.",
      "Fill in the **Title in Google** and **Description** (✨ can write them). Do this for each page.",
      "In the dashboard: **Store settings** → **Google & search engines** to connect Google Search Console.",
    ],
    actions: [["project", "Show page settings"]],
  },
  {
    id: "undo", title: "Undo a mistake or bring back an older version",
    words: ["undo", "mistake", "go back", "revert", "restore", "deleted by accident", "lost", "history", "older version", "backup", "redo", "bring back", "previous version", "earlier version"],
    steps: [
      "Press **⌘Z** (Ctrl+Z) to undo, **⇧⌘Z** to redo.",
      "For older versions, click **🕘** (History): compare and bring back a page or the whole site.",
      "**＋ Save a version** keeps a named copy before big changes.",
    ],
    actions: [["history", "Open History"]],
  },
  {
    id: "password", title: "Password-protect a page",
    words: ["password", "private page", "members only", "protect", "lock", "secret page", "clients only", "staff only"],
    steps: [
      "Open the page, then click outside it so **This page** shows on the right.",
      "Tick **🔒 Password-protect this page** and set the password.",
      "Publish. Visitors see a password box until they type it.",
    ],
    actions: [["project", "Show page settings"]],
  },
  {
    id: "privacy", title: "Cookies and privacy",
    words: ["cookies", "cookie", "privacy", "gdpr", "consent", "cookie banner", "tracking"],
    steps: [
      "With nothing selected, find **Privacy** on the right.",
      "Tick **Ask visitors before loading videos, maps and embeds**.",
      "Add a **🍪 Cookie settings** link to a footer button (in its **Goes to**).",
    ],
    actions: [["project", "Show site settings"]],
  },
  {
    id: "music", title: "Music, sounds and the loading screen",
    words: ["music", "sound", "sounds", "audio", "song", "loading screen", "loader", "splash"],
    steps: ["With nothing selected, find **Music and sounds** or **Loading screen** on the right.", "Upload a song or pick sounds; choose a loading bar or splash."],
    actions: [["project", "Show site settings"]],
  },
  {
    id: "find-replace", title: "Change a word everywhere (find and replace)",
    words: ["find", "replace", "find and replace", "change everywhere", "phone number", "change phone", "change price", "change name everywhere", "update everywhere"],
    steps: ["Press **⇧⌘F** (or **⌘K** → Find and replace).", "Type the old words and the new ones.", "Click **Replace all**, or replace one place at a time."],
    actions: [["find", "Open Find and replace"]],
  },
  {
    id: "comments", title: "Leave notes for your team",
    words: ["comment", "comments", "note for my team", "leave a note", "feedback", "collaborate", "teammate"],
    steps: ["Click a block, then **💬** in its settings.", "Write the note and click **Comment**.", "Teammates reply and **✓ Resolve** it in **💬** (toolbar)."],
    actions: [["comments", "Open Comments"]],
  },
  {
    id: "ab-test", title: "Test two versions (A/B test)",
    words: ["ab test", "a/b", "split test", "experiment", "which works better", "test headline"],
    steps: ["Click the block to test.", "Find **🧪 A/B test** → **🧪 Test a B version**.", "Change the B version; half of visitors see each. Results show which wins."],
  },
  {
    id: "shortcuts", title: "Keyboard shortcuts",
    words: ["shortcut", "shortcuts", "keyboard", "hotkey", "faster", "command bar", "cmd k"],
    steps: [
      "**⌘K** do anything by typing · **⌘Z** undo · **⇧⌘Z** redo",
      "**⌘C / ⌘V** copy and paste a block · **⌘D** duplicate · **⌫** delete",
      "**⌥⌘C / ⌥⌘V** copy and paste a look · **⇧⌘F** find and replace · **Esc** deselect",
    ],
    tip: "On Windows use Ctrl instead of ⌘ and Alt instead of ⌥.",
    actions: [["command", "Open ⌘K"]],
  },
  {
    id: "human-help", title: "Talk to a person, or have it built for me",
    words: ["help", "support", "person", "human", "contact kiki", "someone", "designer", "build it for me", "do it for me", "stuck", "hire"],
    steps: [
      "Click **← Dashboard**, then **Help & support** to ask the KIKI team.",
      "Want it done for you? KIKI's design packages have a designer build your site.",
    ],
  },
];
