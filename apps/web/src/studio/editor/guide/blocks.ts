/**
 * The manual's page for every block: what it's for and how to use it (written), and every one of its settings
 * (from the scan of Studio's controls, so the list stays complete).
 */
import { CONTROLS } from "./controls";
import type { GuideTopic } from "./topics";

interface BlockInfo { type: string; name: string; words: string[]; what: string; steps: string[] }

const BLOCKS: BlockInfo[] = [
  { type: "container", name: "Section", words: ["section block", "container", "box", "group", "wrapper", "row", "column", "columns", "layout"],
    what: "A box that holds other blocks, side by side (a row) or one under another (a column). Pages are built from sections.",
    steps: ["Drag **Section** from BLOCKS onto the page, then drag blocks into it.", "Click an empty part of it to set its direction, gap, alignment, background and padding.", "Sections can also be pop-ups, tabs, shown on every page, closable, or saved to reuse."] },
  { type: "heading", name: "Heading", words: ["heading block", "title block", "headline block", "h1", "h2", "h3"],
    what: "A title: Title size (one main headline per page), Section size or Small.",
    steps: ["Drag **Heading** onto the page and double-click to type.", "Pick its size and text style on the right; headline effects (types itself out, highlighter…) are under Motion."] },
  { type: "text", name: "Text", words: ["text block", "paragraph block", "body text", "description text"],
    what: "Paragraphs of words.",
    steps: ["Drag **Text** onto the page and double-click to type.", "Change its size, color, font and alignment under Style on the right."] },
  { type: "button", name: "Button", words: ["button block", "cta block", "link button"],
    what: "A button that goes to a page, a section, a web address, an email, a phone number, or opens a pop-up.",
    steps: ["Drag **Button** onto the page.", "Set its words (**Label**) and **Goes to** on the right.", "Choose a look, shape, size, icon and hover effect."] },
  { type: "image", name: "Image", words: ["image block", "photo block", "picture block"],
    what: "A photo: crop it to a shape, set the part that stays in view, zoom, enlarge when tapped.",
    steps: ["Drag **Image** onto the page.", "Click **Upload** or **🖼 Library** on the right.", "Write its description, choose a shape, and set its size."] },
  { type: "menu", name: "Menu", words: ["menu block", "navigation block", "navbar"],
    what: "The site's menu: links with drop-downs, your name or logo, a button, and a hamburger on phones.",
    steps: ["Usually at the top of every page already; to add one, drag **Menu** onto the page.", "Edit its links, name, button and look on the right."] },
  { type: "progress", name: "Progress bar", words: ["progress bar", "skill bar", "percentage bar", "goal bar"],
    what: "A bar that fills to a percentage (skills, a fundraising goal).",
    steps: ["Drag **Progress bar** onto the page.", "Set its **Label** and how full it is (%)."] },
  { type: "steps", name: "Steps", words: ["steps block", "timeline block", "process block"],
    what: "Numbered steps side by side with a line between (how it works), or a timeline down the page with dates (our story).",
    steps: ["Drag **Steps** from BLOCKS onto the page.", "Give each step a title, a few words and an optional label (a date) on the right.", "Choose side by side or timeline, numbers or dots."] },
  { type: "plans", name: "Price plans", words: ["price plans block", "pricing block", "pricing table block", "plans block"],
    what: "Up to 4 price cards side by side: each plan's name, price, what's included and a button, with one picked out as Most popular.",
    steps: ["Drag **Price plans** from BLOCKS onto the page.", "On the right, type each plan's name, price, how often and what's included (one per line).", "Set each button's words and where it goes, and tick **Pick this one out** on the plan to highlight."] },
  { type: "logos", name: "Logo strip", words: ["logo strip block", "logos block", "logo row"],
    what: "A row of logos (partners, press, brands you carry), grey until pointed at, in a row or scrolling slowly.",
    steps: ["Drag **Logo strip** from BLOCKS onto the page.", "**＋ Upload logos** on the right and name each one.", "Choose a row or scrolling, the height, spacing and grey."] },
  { type: "quote", name: "Testimonial", words: ["testimonial block", "quote block", "review block"],
    what: "What a customer said, with stars, their name, who they are and their photo.",
    steps: ["Drag **Testimonial** from BLOCKS onto the page.", "Type what they said, pick the stars, and add their name, who they are and a photo on the right.", "Choose a card, plain, or big and centered."] },
  { type: "gallery", name: "Gallery", words: ["gallery block", "photo gallery block", "image gallery block"],
    what: "Many photos in an even grid or a masonry wall, 2–5 columns, that enlarge full screen when tapped.",
    steps: ["Drag **Gallery** from BLOCKS onto the page.", "**＋ Upload photos** on the right (several at once) and say what each shows.", "Choose the layout, columns, shape, spacing, captions and enlarging."] },
  { type: "ticker", name: "Scrolling text", words: ["scrolling text block", "ticker block", "marquee block"],
    what: "Words that glide across the page in a loop, like a news ticker: offers, news, what you do.",
    steps: ["Drag **Scrolling text** from BLOCKS onto the page.", "Type **The words** on the right, one per line.", "Choose what goes between them, the speed and direction; colors and size are under Style."] },
  { type: "list", name: "List", words: ["list block", "bullet list block", "checklist block", "icon list"],
    what: "Lines with a mark before each one (✓ ticks, numbers, dots, arrows, stars, your own emoji), in 1–3 columns.",
    steps: ["Drag **List** from BLOCKS onto the page.", "Type **The list** on the right, one line for each point.", "Choose the mark, a circle behind it, its color, the columns and the spacing."] },
  { type: "stat", name: "Number", words: ["number block", "counter block", "stat block", "stats block", "count up number"],
    what: "A big number with words under it (2,500+ happy clients, 4.9★ average rating) that counts up as it scrolls into view.",
    steps: ["Drag **Number** from BLOCKS onto the page.", "Type **The number** as it should look (500+, $1.2M, 98%) and the **Words under it** on the right.", "Choose the look, size, color, and whether it counts up."] },
  { type: "compare", name: "Before / after", words: ["before after", "before and after", "before/after", "compare photos", "comparison slider", "image comparison", "photo slider compare", "transformation"],
    what: "Two photos on top of each other with a handle visitors drag to compare: a makeover, a clean, a renovation, a haircut.",
    steps: ["Drag **Before / after** from BLOCKS onto the page, or **＋ Add section** → Gallery → **Before and after**.", "Upload the **Before photo** and the **After photo** on the right (taken from the same spot) and say what each shows.", "Set the labels, where the handle starts and the shape."] },
  { type: "table", name: "Table", words: ["table block", "table", "grid of cells", "spreadsheet", "rows and columns", "columns and rows", "chart of prices"],
    what: "Rows and columns of words: opening hours, a price list, plans compared, a class timetable. Today's row can light up.",
    steps: ["Drag **Table** from BLOCKS onto the page (it starts as opening hours).", "Type in the cells on the right; ＋ Row, ＋ Column, ↑ ↓ to move rows, ✕ to remove.", "Or **📋 Paste from a spreadsheet**, or start from Opening hours, Price list, Comparison or Class timetable."] },
  { type: "form", name: "Contact form", words: ["form block", "contact form block"],
    what: "Questions visitors answer and send to your inbox (with steps and questions that show for some answers).",
    steps: ["Drag **Contact form** onto the page.", "Add, remove and reorder questions on the right; set the button and thank-you words."] },
  { type: "slideshow", name: "Slideshow", words: ["slideshow", "carousel", "slider", "photo slider"],
    what: "Photos that slide: swipe, arrows, dots, autoplay, 1–4 at a time, captions and links.",
    steps: ["Drag **Slideshow** onto the page.", "Add slides (photo, description, caption, link) and choose how it plays on the right."] },
  { type: "faq", name: "FAQ", words: ["faq block", "questions and answers", "accordion"],
    what: "Questions that open to show their answer (Google reads them too).",
    steps: ["Drag **FAQ** onto the page.", "Add questions and answers on the right, choose a look."] },
  { type: "countdown", name: "Countdown", words: ["countdown", "timer", "count down", "launch timer"],
    what: "Days, hours, minutes and seconds until a date, then a message.",
    steps: ["Drag **Countdown** onto the page.", "Set the date and time, its words and what it says when done."] },
  { type: "video", name: "Video", words: ["video block", "youtube", "vimeo", "youtube video"],
    what: "A YouTube or Vimeo video, or a video file.",
    steps: ["Drag **Video** onto the page.", "Paste the video's link on the right and give it a title."] },
  { type: "map", name: "Map", words: ["map block", "google map", "location map", "map of our location"],
    what: "A Google map of an address.",
    steps: ["Drag **Map** onto the page.", "Type the address and set the zoom on the right."] },
  { type: "embed", name: "Embed", words: ["embed block", "embed", "iframe", "embed code", "html code", "calendly", "spotify", "booking calendar", "external widget"],
    what: "Something from another website: a booking calendar, a form, a playlist, a social post.",
    steps: ["Drag **Embed** onto the page.", "Paste the link or embed code on the right; set its height."] },
  { type: "collection", name: "Collection list", words: ["collection list", "list block", "cards block", "dynamic list"],
    what: "Shows one of your lists (team, services, testimonials…) as cards that update when the list changes.",
    steps: ["Make the list in **🗂 Content** first.", "Drag **Collection list** onto the page and pick the list.", "Choose columns, sorting and how many; click a card to style them all."] },
  { type: "social", name: "Social links", words: ["social block", "social icons", "social media links"],
    what: "Icons linking to your Instagram, Facebook, TikTok, YouTube, WhatsApp and more.",
    steps: ["Drag **Social links** onto the page.", "Add each network and its link; choose the look and shape."] },
  { type: "divider", name: "Divider", words: ["divider", "line", "separator", "horizontal rule"],
    what: "A line between parts of a page.",
    steps: ["Drag **Divider** onto the page.", "Set its thickness, style, color and width."] },
  { type: "spacer", name: "Spacer", words: ["spacer", "empty space", "gap block", "more space"],
    what: "Empty space between blocks.",
    steps: ["Drag **Spacer** onto the page.", "Set its height."] },
  { type: "search", name: "Search box", words: ["search box block", "search block", "site search"],
    what: "A box where visitors search your pages and list items as they type.",
    steps: ["Drag **Search box** onto the page (often in the header).", "Set the hint in the box and the 'nothing found' words."] },
  { type: "plugin", name: "Live from KIKI blocks", words: ["live block", "kiki block", "booking block", "products block", "menu block live", "reviews block"],
    what: "Blocks filled from your KIKI dashboard: products, booking, your menu, reviews, events and more. They update by themselves.",
    steps: ["Find them under **Live from KIKI** in BLOCKS.", "Drag one onto the page and choose its options on the right."] },
  { type: "component", name: "Component copy", words: ["component copy", "copy of a component"],
    what: "A copy of a reusable component: edit the original and every copy changes.",
    steps: ["Add one from **Components** or ⌘K.", "Give the copy its own words, links and photos on the right, or make it separate."] },
];

/** Settings every block has (Style, Size, Phones, Motion, Schedule): listed once in their own topic. */
const SHARED_SECTIONS = new Set(["Style", "Size", "Phones", "Motion", "Schedule"]);

export const BLOCK_TOPICS: GuideTopic[] = BLOCKS.map((b) => {
  const own = CONTROLS.filter((c) => c.blocks.includes(b.type) && c.kind === "setting").map((c) => c.label);
  return {
    id: `block-${b.type}`,
    title: `The ${b.name} block`,
    words: [b.name.toLowerCase(), ...b.words],
    blocks: [b.type],
    steps: [b.what, ...b.steps],
    tip: own.length ? `Its own settings: ${own.slice(0, 18).join(" · ")}. Every block also has Style, Size, Phones, Motion and Schedule.` : "Every block also has Style, Size, Phones, Motion and Schedule settings.",
  };
});

export const BLOCK_SETTINGS_TOPIC: GuideTopic = {
  id: "block-settings", title: "Settings every block has",
  words: ["settings", "style settings", "size", "width", "height", "spacing", "border", "corner", "rounded", "shadow", "animation", "animate", "scroll", "motion", "hover", "hide"],
  steps: [
    "Click any block; its settings open on the right.",
    `**Style**: ${CONTROLS.filter((c) => c.section === "Style" && c.kind === "setting").map((c) => c.label).slice(0, 14).join(", ")}.`,
    `**Size**: ${CONTROLS.filter((c) => c.section === "Size").map((c) => c.label).slice(0, 8).join(", ")}.`,
    "**Phones**: size, spacing and alignment just for phones; hide on phones or computers.",
    "**Motion**: appear as it scrolls into view, hover effects, parallax, sticky.",
    "**Schedule**: show it only on certain dates, days or times.",
  ],
};

export { SHARED_SECTIONS };
