import { z } from "zod";

export const ANIMATIONS = ["fade", "slide-up", "slide-down", "slide-left", "slide-right", "zoom", "blur"] as const;
/** What a block does when the mouse is over it (computers only). "tilt" leans toward the pointer in 3D. */
/** Photo filters (CSS filters, the file is never changed): black and white, sepia, warm, cool, vivid, soft, dramatic, faded. */
export const IMAGE_FILTERS = ["bw", "sepia", "warm", "cool", "vivid", "soft", "dramatic", "fade"] as const;
/** Background patterns, drawn in the block's text color (so they suit light and dark sections). */
export const PATTERNS = ["dots", "polka", "grid", "lines", "diagonal", "checks"] as const;
/** Drop shadows under a block (soft to large, or a glow in the site's color). */
export const SHADOWS = ["soft", "medium", "large", "color"] as const;
export const HOVER_EFFECTS = ["lift", "grow", "shadow", "glow", "tilt", "dim"] as const;
/** What a block does while the page scrolls: its background photo moves slower (parallax), or it stays on screen. */
export const SCROLL_EFFECTS = ["parallax", "sticky"] as const;
/** Headline effects, played once as the headline comes into view. */
export const TEXT_EFFECTS = ["typing", "words", "highlight", "gradient"] as const;
/** Site-wide text styles a heading or text can use (see typography.ts). */
export const TEXT_STYLE_KEYS = ["display", "h1", "h2", "h3", "body", "small", "label"] as const;
const TextStyleSchema = z.object({
  fontSize: z.number().min(8).max(200), fontWeight: z.number().min(100).max(900), lineHeight: z.number().min(0.8).max(3),
  letterSpacing: z.number().min(-0.1).max(0.5), uppercase: z.boolean().optional(), mobileSize: z.number().min(8).max(120).optional(),
});
/** The whole site's motion, chosen in Site style. */
export const MOTION_LEVELS = ["none", "subtle", "smooth", "lively", "playful"] as const;
// "step" isn't a question: it starts the next step of the form (its label is the step's title)
export const FORM_FIELD_TYPES = ["name", "email", "phone", "message", "text", "choice", "multi", "checkbox", "number", "date", "time", "rating", "step"] as const;
/** Shaped section edges: the section's top or bottom drawn as a wave, curve, slant… in the next section's color. */
export const EDGE_SHAPES = ["wave", "waves", "curve", "arch", "slant", "triangle", "zigzag", "drips"] as const;
const EdgeSchema = z.object({
  shape: z.enum(EDGE_SHAPES),
  height: z.number().min(8).max(240), // px on a computer; phones get less
  color: z.string().max(60).optional(), // the color it cuts into (blank = the site's background)
  flip: z.boolean().optional(), // mirrored left to right
});
export const SOUNDS = ["pop", "tick", "click", "chime", "bubble", "whoosh", "success", "soft"] as const;
export const SoundSchema = z.enum(SOUNDS);
/** What a quick contact button does. */
export const CONTACT_KINDS = ["call", "whatsapp", "text", "email", "link", "top"] as const;

/** What goes between the words of Scrolling text. */
export const TICKER_SEPARATORS = ["star", "dot", "diamond", "slash", "dash", "heart", "none"] as const;

/** The marks a List block can put before each line. */
export const LIST_MARKERS = ["check", "dot", "number", "arrow", "star", "heart", "cross", "icon", "custom"] as const;

/** Where a page can be shared: the phone's own Share menu, networks' share pages, email, and copying the link. */
export const SHARE_TARGETS = ["native", "whatsapp", "facebook", "x", "linkedin", "pinterest", "email", "copy"] as const;
export const SOCIAL_NETWORKS = ["instagram", "facebook", "tiktok", "x", "youtube", "linkedin", "whatsapp", "pinterest", "email", "phone", "website"] as const;
export const BUTTON_VARIANTS = ["solid", "outline", "soft", "ghost", "gradient", "link"] as const;

/** Image crop shapes ("circle" is a square drawn round). */
export const IMAGE_RATIOS = ["1:1", "4:3", "3:2", "16:9", "21:9", "3:4", "2:3", "9:16", "circle"] as const;
export type ImageRatio = (typeof IMAGE_RATIOS)[number];

export const StyleSchema = z.object({
    color: z.string().optional(),
    backgroundColor: z.string().optional(),
    fontSize: z.number().optional(),
    fontWeight: z.number().optional(),
    fontFamily: z.string().max(300).optional(), // this block's own font (blank = the site's font)
    lineHeight: z.number().optional(),
    letterSpacing: z.number().min(-0.1).max(0.5).optional(), // in em (0.05 = a little wider)
    textStyle: z.enum(TEXT_STYLE_KEYS).optional(), // a site text style; the block's own size/weight/etc. go on top
    textAlign: z.enum(["left", "right", "center", "justify"]).optional(),
    // Where the block sits across its section: at the start (left), the middle or the end (right); blank = the section decides
    place: z.enum(["start", "center", "end"]).optional(),
    // Spacing
    padding: z.number().optional(),
    paddingX: z.number().optional(), // left + right (overrides padding)
    paddingY: z.number().optional(), // top + bottom (overrides padding)
    // Shape
    borderRadius: z.number().optional(),
    borderWidth: z.number().optional(),
    borderColor: z.string().optional(),
    borderStyle: z.enum(["solid", "dashed", "dotted", "double"]).optional(),
    borderSides: z.enum(["all", "top", "bottom", "left", "right", "topbottom", "leftright"]).optional(), // blank = all
    textShadow: z.enum(["soft", "strong", "glow"]).optional(), // behind the words (readable over photos)
    shadow: z.enum(SHADOWS).optional(), // a drop shadow under it
    opacity: z.number().min(10).max(100).optional(), // % (100 = solid)
    glass: z.boolean().optional(), // frosted glass: its background half see-through, blurring what's behind it
    // Size
    maxWidth: z.number().optional(), // also centers the block
    minWidth: z.number().optional(),
    minHeight: z.number().optional(),
    height: z.number().optional(),
    flex: z.number().optional(), // share of the row's width (1 = equal columns)
    // Phones (pages narrower than 640px): overrides for small screens, and hiding.
    // Big text and spacing also shrink automatically on phones unless set here.
    mobile: z
      .object({
        fontSize: z.number(),
        padding: z.number(),
        paddingX: z.number(),
        paddingY: z.number(),
        textAlign: z.enum(["left", "right", "center", "justify"]),
        height: z.number(),
        gap: z.number(),
      })
      .partial()
      .optional(),
    hideOnMobile: z.boolean().optional(),
    hideOnDesktop: z.boolean().optional(),
    // Scheduled: shown only between two dates (both days included), on some weekdays (0 = Sunday) and/or between two
    // times of day (an end before the start runs past midnight), in the time zone tz. Blank parts mean "any".
    show: z.object({
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      days: z.array(z.number().int().min(0).max(6)).max(7).optional(),
      start: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      end: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      tz: z.string().max(60).optional(),
    }).optional(),
    // Backgrounds beyond a color: a photo (with a darkening overlay so text stays readable) or a gradient
    backgroundImage: z.string().max(1000).optional(),
    backgroundFocus: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).optional(), // the photo's point kept in view
    overlay: z.number().min(0).max(90).optional(), // % darkness over the photo
    gradient: z.object({ from: z.string(), to: z.string(), angle: z.number().min(0).max(360) }).optional(),
    // A pattern over the background color, gradient or photo, in the text color, light to strong
    pattern: z.object({ kind: z.enum(PATTERNS), strength: z.enum(["light", "medium", "strong"]), size: z.enum(["small", "medium", "large"]).optional() }).optional(),
    // A short silent video looping behind the content (MP4 or WebM file); the background photo shows while it loads,
    // for people who turn off motion, and on phones unless videoOnPhones
    backgroundVideo: z.string().max(1000).optional(),
    videoOnPhones: z.boolean().optional(),
    // Shaped top and bottom edges (sections)
    edges: z.object({ top: EdgeSchema.optional(), bottom: EdgeSchema.optional() }).optional(),
    // Fade/slide/zoom in as it scrolls into view (and optionally out as it leaves)
    animate: z
      .object({
        effect: z.enum(ANIMATIONS),
        duration: z.number().min(100).max(4000).optional(), // ms
        delay: z.number().min(0).max(4000).optional(), // ms
        out: z.boolean().optional(), // also fade out when scrolling past
        stagger: z.number().min(0).max(1000).optional(), // containers: the blocks inside play one after another (ms apart) instead
      })
      .optional(),
    hover: z.enum(HOVER_EFFECTS).optional(),
    scroll: z.enum(SCROLL_EFFECTS).optional(),
});

/** A plugin block's setting: plain values only, so any host can store and validate them. */
export const PluginValueSchema = z.union([z.string().max(2000), z.number(), z.boolean()]);

/** A link in a menu (pages are "#/path"). */
export const MenuLinkSchema = z.object({ label: z.string().max(60), href: z.string().max(500) });
export const MenuItemSchema = MenuLinkSchema.extend({
  children: z.array(MenuLinkSchema).max(12).optional(), // a drop-down
});
export const MENU_VARIANTS = ["classic", "centered", "pill", "underline", "bold"] as const;

const base = {
  id: z.string(),
  style: StyleSchema,
  children: z.array(z.string()), // IDs of child nodes, not the nodes themselves
  // In a collection list's card: which of the item's fields this block shows ({ text: "name", src: "photo" })
  bind: z.partialRecord(z.enum(["text", "label", "href", "src", "alt"]), z.string().max(40)).optional(),
};

export const FIELD_TYPES = ["text", "longtext", "image", "link", "number"] as const;

// ---------- Nodes: each block type and its own props ----------
/** One copy's own words, links and photos (by the original's block ID); blank = the original's. */
export const OverrideSchema = z.object({
  text: z.string().max(5000).optional(), // headings and text
  label: z.string().max(200).optional(), // buttons
  href: z.string().max(1000).optional(), // buttons
  src: z.string().max(1000).optional(), // images
  alt: z.string().max(250).optional(), // images
});

export const NodeSchema = z.discriminatedUnion("type", [
  // A copy of a reusable component: drawn from the component's original, so changing the original changes
  // every copy. Each copy can have its own words, links and photos (overrides) and its own spacing and motion.
  z.object({
    ...base,
    type: z.literal("component"),
    props: z.object({
      componentId: z.string(),
      overrides: z.record(z.string(), OverrideSchema).optional(),
    }),
  }),
  z.object({
    ...base,
    type: z.literal("container"),
    props: z.object({
      direction: z.enum(["row", "column"]),
      gap: z.number(),
      align: z.enum(["start", "center", "end", "stretch"]).optional(), // cross-axis
      justify: z.enum(["start", "center", "end", "between"]).optional(), // main axis
      wrap: z.boolean().optional(), // let row items flow onto new lines on small screens
      stackOnMobile: z.boolean().optional(), // rows: put items under each other on phones
      // A section on the Home page shown on every page too (e.g. a shared footer), at the top or the bottom
      everyPage: z.enum(["top", "bottom"]).optional(),
      // The section's name for links ("prices" → a button can go to #/#prices and the page scrolls there)
      anchor: z.string().max(40).regex(/^[a-z0-9][a-z0-9-]*$/).optional(),
      // A slider: the blocks inside (cards) in one row that swipes sideways, so many at a time show (fewer on
      // phones), with arrow buttons; works without JavaScript (swipe or scroll), the arrows need it
      slider: z.object({ perView: z.number().int().min(1).max(4), arrows: z.boolean() }).optional(),
      // Tabs: each block inside is one tab (labels in order); visitors see one at a time
      tabs: z.object({ labels: z.array(z.string().max(40)).max(12), look: z.enum(["underline", "pills"]).optional() }).optional(),
      // Visitors can close it (✕); it stays closed on their device until its words change (an announcement bar)
      dismiss: z.boolean().optional(),
      // A pop-up: hidden until a button opens it, or it opens by itself after a delay
      popup: z
        .object({
          name: z.string().max(60),
          opens: z.enum(["button", "delay", "leave"]), // leave = when the mouse heads for the top of the window
          delay: z.number().min(0).max(120).optional(), // seconds, for "delay"
          once: z.boolean().optional(), // only once per visit
          size: z.enum(["small", "medium", "large", "full"]),
          position: z.enum(["center", "bottom", "corner"]),
        })
        .optional(),
    }),
  }),
  z.object({
    ...base,
    type: z.literal("heading"),
    props: z.object({
      text: z.string(),
      level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      effect: z.enum(TEXT_EFFECTS).optional(),
    }),
  }),
  z.object({
    ...base,
    type: z.literal("text"),
    props: z.object({
      text: z.string(),
      // Long text folded: only the first lines show, with Read more (and Show less) to open and close the rest
      more: z.object({ lines: z.number().int().min(1).max(20), label: z.string().max(30), less: z.string().max(30) }).optional(),
    }),
  }),
  z.object({
    ...base,
    type: z.literal("button"),
    props: z.object({
      label: z.string(),
      href: z.string(),
      variant: z.enum(BUTTON_VARIANTS).optional(), // the look (default: solid)
      shape: z.enum(["rounded", "pill", "square"]).optional(),
      size: z.enum(["small", "medium", "large"]).optional(),
      icon: z.string().max(4).optional(), // an emoji or symbol, e.g. "→"
      lineIcon: z.string().max(40).optional(), // or one of the built-in line icons (icons.ts), shown instead of `icon`
      iconAfter: z.boolean().optional(),
      hover: z.enum(["none", "lift", "grow", "glow", "shine"]).optional(),
      fullWidth: z.boolean().optional(),
      opens: z.string().max(60).optional(), // the id of a pop-up section this button opens
      sound: z.union([SoundSchema, z.literal("none")]).optional(), // its own click sound (else the site's)
    }),
  }),
  z.object({
    ...base,
    type: z.literal("image"),
    props: z.object({
      src: z.string(),
      alt: z.string(),
      // Purely decorative (no alt text needed: screen readers skip it)
      decorative: z.boolean().optional(),
      // Crop without changing the file: a shape, the point that stays in view, and zoom
      ratio: z.enum(IMAGE_RATIOS).optional(),
      focus: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).optional(),
      zoom: z.number().min(100).max(400).optional(),
      fit: z.enum(["cover", "contain"]).optional(), // "contain" shows the whole photo inside the shape
      // Tapping opens the whole photo full screen, with the section's other enlargeable photos to swipe through
      lightbox: z.boolean().optional(),
      filter: z.enum(IMAGE_FILTERS).optional(), // a look over the photo
      colorOnHover: z.boolean().optional(), // the filter fades away when pointed at (e.g. black and white → color)
      hoverSrc: z.string().max(1000).optional(), // a second photo that fades in when pointed at (computers)
    }),
  }),
  // The site's menu: drop-downs, a hamburger on phones, across the top or down the side, in 5 styles.
  z.object({
    ...base,
    type: z.literal("menu"),
    props: z.object({
      brand: z.string().max(80),
      logo: z.string().max(1000).optional(),
      items: z.array(MenuItemSchema).max(12),
      cta: MenuLinkSchema.optional(), // a button at the end, e.g. "Book now"
      placement: z.enum(["top", "side"]),
      variant: z.enum(MENU_VARIANTS),
      hamburger: z.enum(["phones", "always", "never"]), // when the links fold into ☰
      sticky: z.boolean().optional(), // top menus stay at the top while scrolling
    }),
  }),
  // Space between blocks
  z.object({ ...base, type: z.literal("spacer"), props: z.object({ height: z.number().min(4).max(400) }) }),
  // A line between sections
  z.object({
    ...base,
    type: z.literal("divider"),
    props: z.object({ thickness: z.number().min(1).max(12), lineStyle: z.enum(["solid", "dashed", "dotted"]), color: z.string().optional(), width: z.number().min(5).max(100) }),
  }),
  // A YouTube or Vimeo video (privacy-friendly players), or a video file
  z.object({ ...base, type: z.literal("video"), props: z.object({
    url: z.string().max(1000),
    title: z.string().max(120),
    ratio: z.enum(["16:9", "4:3", "1:1", "4:5", "9:16"]).optional(), // its shape (blank = wide, or a file's own shape)
    autoplay: z.boolean().optional(), // plays by itself, silent and looping (with a pause button; still for people who turn off motion)
    controls: z.boolean().optional(), // a playing-by-itself video file also shows the player's controls
    poster: z.string().max(1000).optional(), // a video file's cover picture before it plays
    start: z.number().int().min(0).max(86400).optional(), // start at this second
  }) }),
  // A map of an address
  // A collection list: the collection's items as cards (each card drawn from one design, its blocks showing the item's fields)
  z.object({
    ...base,
    type: z.literal("collection"),
    props: z.object({
      collectionId: z.string(),
      templateId: z.string(), // the card design (kept off the page, like a component original)
      columns: z.number().min(1).max(4), // on computers (phones always show one)
      gap: z.number().min(0).max(80),
      sort: z.string().max(60).optional(), // "field" or "-field" (newest/largest first); blank = the collection's own order
      limit: z.number().min(1).max(500).optional(),
      empty: z.string().max(200).optional(), // shown when there's nothing yet
    }),
  }),
  // Something from another service (a booking calendar, a form, a playlist…): a link to it, or the code it gives you.
  // Links to known services are shown directly; pasted code runs in a sealed-off frame that can't reach the site.
  z.object({
    ...base,
    type: z.literal("embed"),
    props: z.object({
      code: z.string().max(20000), // a link (https://…) or embed code
      title: z.string().max(120), // what it is, for screen readers
      height: z.number().min(80).max(3000),
    }),
  }),
  z.object({ ...base, type: z.literal("map"), props: z.object({
    address: z.string().max(300),
    zoom: z.number().min(3).max(20),
    // Several locations: a list beside the map (each with Directions); picking one shows it on the map. Used when 2+
    places: z.array(z.object({ name: z.string().max(80), address: z.string().max(300) })).max(12).optional(),
  }) }),
  // Links to social profiles
  z.object({
    ...base,
    type: z.literal("social"),
    props: z.object({
      links: z.array(z.object({ network: z.enum(SOCIAL_NETWORKS), url: z.string().max(500) })).max(12),
      look: z.enum(["brand", "mono", "outline"]),
      shape: z.enum(["circle", "pill"]),
    }),
  }),
  // Share this page: buttons that open each network's own share page with this page's address (plain links, no
  // outside scripts), email it, copy the link, or the phone's Share menu; the address is filled in on the visitor's
  // device, so the buttons show once the page's script runs
  z.object({
    ...base,
    type: z.literal("share"),
    props: z.object({
      label: z.string().max(40), // words before the buttons ("Share"); blank = none
      targets: z.array(z.enum(SHARE_TARGETS)).min(1).max(8),
      look: z.enum(["brand", "mono", "outline"]),
      shape: z.enum(["circle", "pill"]),
    }),
  }),
  // A contact form: messages go to the host app's inbox (e.g. the business's KIKI Messages)
  z.object({
    ...base,
    type: z.literal("form"),
    props: z.object({
      title: z.string().max(80), // which form it is, in the inbox
      fields: z.array(z.object({
        id: z.string().max(40),
        label: z.string().max(80),
        type: z.enum(FORM_FIELD_TYPES),
        required: z.boolean().optional(),
        options: z.array(z.string().max(80)).max(20).optional(), // for "choice" and "multi" (pick several)
        // Asked only when another question (by id) has this answer (a choice, or "Yes" for a tick box)
        showIf: z.object({ field: z.string().max(40), equals: z.string().max(80) }).optional(),
      })).min(1).max(25),
      button: z.string().max(40),
      success: z.string().max(300), // shown after sending
    }),
  }),
  // Questions and answers that open when tapped (works without JavaScript); can tell Google it's an FAQ
  z.object({
    ...base,
    type: z.literal("faq"),
    props: z.object({
      items: z.array(z.object({ q: z.string().max(300), a: z.string().max(3000) })).min(1).max(40),
      look: z.enum(["cards", "lines", "plain"]),
      openFirst: z.boolean().optional(),
      seo: z.boolean().optional(), // false = don't add the FAQ for search engines
    }),
  }),
  // Photos that slide: swipe, arrows, dots, and an optional autoplay
  z.object({
    ...base,
    type: z.literal("slideshow"),
    props: z.object({
      slides: z.array(z.object({ src: z.string().max(1000), alt: z.string().max(250), caption: z.string().max(200).optional(), href: z.string().max(1000).optional() })).min(1).max(20),
      ratio: z.enum(["16:9", "21:9", "4:3", "3:2", "1:1", "3:4"]),
      autoplay: z.number().min(0).max(30), // seconds per slide (0 = off)
      arrows: z.boolean(),
      dots: z.boolean(),
      perView: z.number().min(1).max(4).optional(), // slides showing at once on computers (phones show 1)
    }),
  }),
  // Counts down to a date and time ("Grand opening in 3 days 4 hours")
  z.object({
    ...base,
    type: z.literal("countdown"),
    props: z.object({
      to: z.string().max(40), // ISO date and time, e.g. 2027-01-01T09:00:00.000Z
      label: z.string().max(120),
      done: z.string().max(200), // shown once the time has come
      look: z.enum(["boxes", "plain"]),
      seconds: z.boolean().optional(),
    }),
  }),
  // A progress bar ("Skills 80%", "Goal: 60% raised"), which fills as it scrolls into view
  z.object({
    ...base,
    type: z.literal("progress"),
    props: z.object({ label: z.string().max(120), value: z.number().min(0).max(100), showValue: z.boolean().optional() }),
  }),
  // Steps ("How it works": 1 Book, 2 Visit, 3 Enjoy) side by side with a line between, or a timeline down the
  // page with dates ("2015: our first shop"); each a title, a few words, and a label (a date, a time, "Step one")
  z.object({
    ...base,
    type: z.literal("steps"),
    props: z.object({
      items: z.array(z.object({ title: z.string().max(120), text: z.string().max(600), label: z.string().max(40).optional() })).max(12),
      look: z.enum(["row", "timeline"]),
      marker: z.enum(["number", "dot"]),
      accent: z.boolean(), // the marks and line in the site's main color
    }),
  }),
  // An icon from the built-in line icons (icons.ts), in the block's text color (blank = the site's main color), plain
  // or on a soft circle or rounded square; with words for screen readers (blank = just decoration) and an optional link
  z.object({
    ...base,
    type: z.literal("icon"),
    props: z.object({
      name: z.string().max(40),
      size: z.number().min(12).max(160), // px
      shape: z.enum(["none", "circle", "square"]),
      weight: z.enum(["thin", "regular", "bold"]),
      label: z.string().max(120).optional(),
      href: z.string().max(1000).optional(),
    }),
  }),
  // "On this page": links to the page's headings (level 2, and 3 if asked), which it finds and keeps up to date
  z.object({
    ...base,
    type: z.literal("toc"),
    props: z.object({
      title: z.string().max(80), // blank = no title
      depth: z.enum(["h2", "h2h3"]),
      numbered: z.boolean(),
      look: z.enum(["list", "box", "row"]), // a plain list, in a box, or side by side (like tabs)
    }),
  }),
  // Price plans: up to 4 cards side by side, each a name, a price and how often ("/month"), a line about it, what's
  // included (✓ each), and a button; one can be picked out ("Most popular") in the site's color
  z.object({
    ...base,
    type: z.literal("plans"),
    props: z.object({
      plans: z.array(z.object({
        name: z.string().max(60),
        price: z.string().max(30), // as typed: "$49", "Free", "From £20"
        period: z.string().max(40).optional(), // "/month", "per visit"
        blurb: z.string().max(300).optional(),
        features: z.array(z.string().max(160)).max(20),
        button: z.object({ label: z.string().max(60), href: z.string().max(1000) }).optional(),
        featured: z.boolean().optional(),
        yearly: z.object({ price: z.string().max(30), period: z.string().max(40).optional() }).optional(), // its price when paying yearly
      })).max(4),
      // A Monthly / Yearly switch above the plans (shown when on and a plan has a yearly price); visitors flip it to
      // see the other prices. "save" is a note by the yearly side ("Save 20%"); "start" is the side shown first.
      billing: z.object({ month: z.string().max(30), year: z.string().max(30), save: z.string().max(40).optional(), start: z.enum(["month", "year"]) }).optional(),
      badge: z.string().max(30), // the picked-out plan's badge ("Most popular"); blank = no badge
      look: z.enum(["cards", "outline"]), // filled cards, or outlined
    }),
  }),
  // A logo strip: partners, press, brands carried; grey until pointed at; in a row or scrolling slowly in a loop
  z.object({
    ...base,
    type: z.literal("logos"),
    props: z.object({
      logos: z.array(z.object({ src: z.string().max(2000), alt: z.string().max(120), href: z.string().max(1000).optional() })).max(24),
      look: z.enum(["row", "scroll"]),
      height: z.number().min(20).max(120), // each logo's height (px); widths follow their shapes
      gap: z.number().min(16).max(96),
      grey: z.boolean(), // grey and a little faded until pointed at
    }),
  }),
  // A testimonial: what a customer said, their stars, name, what they are ("Bride, June 2026") and their photo
  z.object({
    ...base,
    type: z.literal("quote"),
    props: z.object({
      quote: z.string().max(1000),
      name: z.string().max(80),
      role: z.string().max(80).optional(),
      photo: z.string().max(1000).optional(), // a round photo by the name (decorative: the name says who)
      stars: z.number().int().min(0).max(5), // 0 = no stars
      look: z.enum(["card", "plain", "big"]), // big: one large centered quote, for a section of its own
    }),
  }),
  // A photo gallery: many photos in an even grid (cropped to one shape) or a masonry wall (each its own shape),
  // 2–5 columns (2 on phones), enlarging full screen when tapped to swipe through
  z.object({
    ...base,
    type: z.literal("gallery"),
    props: z.object({
      photos: z.array(z.object({ src: z.string().max(1000), alt: z.string().max(250), caption: z.string().max(200).optional() })).max(60),
      layout: z.enum(["grid", "masonry"]),
      columns: z.number().int().min(2).max(5),
      ratio: z.enum(["1:1", "4:3", "3:2", "16:9", "3:4", "2:3"]), // grid only
      gap: z.number().min(0).max(40),
      radius: z.number().min(0).max(40),
      lightbox: z.boolean(),
      captions: z.enum(["none", "below", "hover"]),
      filter: z.enum(IMAGE_FILTERS).optional(), // one look over every photo
      colorOnHover: z.boolean().optional(),
    }),
  }),
  // Scrolling text: words that glide across in a loop ("Free delivery ✦ New arrivals ✦ Book online"), pausing on
  // hover or focus, and standing still for people who turn off motion (and in the editor)
  z.object({
    ...base,
    type: z.literal("ticker"),
    props: z.object({
      items: z.array(z.string().max(120)).max(20),
      separator: z.enum(TICKER_SEPARATORS),
      speed: z.enum(["slow", "normal", "fast"]),
      direction: z.enum(["left", "right"]),
      uppercase: z.boolean().optional(),
    }),
  }),
  // A list with a mark before each line (✓ what's included, 1 2 3 steps, an emoji…), in 1–3 columns
  z.object({
    ...base,
    type: z.literal("list"),
    props: z.object({
      items: z.array(z.string().max(300)).max(40), // empty lines are skipped on the page
      marker: z.enum(LIST_MARKERS),
      custom: z.string().max(4).optional(), // the mark when marker is "custom" (an emoji or symbol)
      lineIcon: z.string().max(40).optional(), // the mark when marker is "icon" (a built-in line icon)
      circle: z.boolean().optional(), // the mark in a filled circle
      accent: z.boolean(), // the mark in the site's main color
      columns: z.number().int().min(1).max(3),
      spacing: z.enum(["tight", "normal", "roomy"]),
    }),
  }),
  // A number that counts up as it scrolls into view ("2,500+ happy clients", "4.9★ average rating"): what goes
  // before and after it, how many decimals, the words under it, and whether it counts (it never does for people
  // who turn off motion, and the page always holds the real number)
  z.object({
    ...base,
    type: z.literal("stat"),
    props: z.object({
      value: z.number().min(-1e12).max(1e12),
      decimals: z.number().int().min(0).max(2),
      prefix: z.string().max(12).optional(), // "$", "£", "~"
      suffix: z.string().max(16).optional(), // "+", "%", "k", "★", " years"
      label: z.string().max(120), // the words under it
      countUp: z.boolean(),
      look: z.enum(["plain", "card", "line"]), // card: a soft box; line: a short line in the site's color under the number
      size: z.enum(["s", "m", "l"]),
      accent: z.boolean(), // the number in the site's main color
    }),
  }),
  // Before and after: two photos on top of each other with a handle visitors drag (or arrow-key) to compare
  z.object({
    ...base,
    type: z.literal("compare"),
    props: z.object({
      before: z.string().max(1000),
      beforeAlt: z.string().max(250),
      after: z.string().max(1000),
      afterAlt: z.string().max(250),
      beforeLabel: z.string().max(40).optional(), // blank = no label
      afterLabel: z.string().max(40).optional(),
      start: z.number().min(0).max(100), // where the handle starts (% from the left)
      ratio: z.enum(["1:1", "4:3", "3:2", "16:9", "3:4", "2:3"]),
    }),
  }),
  // A table (opening hours, a price list, a comparison): rows of cells, a header row and/or first column, a look,
  // the last column on the right (prices), and today's row highlighted (opening hours, in the visitor's language)
  z.object({
    ...base,
    type: z.literal("table"),
    props: z.object({
      rows: z.array(z.array(z.string().max(300)).min(1).max(8)).min(1).max(60),
      headerRow: z.boolean().optional(),
      headerCol: z.boolean().optional(),
      look: z.enum(["lines", "striped", "boxed", "plain"]),
      alignLast: z.boolean().optional(),
      today: z.boolean().optional(),
      caption: z.string().max(200).optional(), // what the table is, for screen readers (and shown above it if `showCaption`)
      showCaption: z.boolean().optional(),
    }),
  }),
  // A block the HOST app provides (e.g. a live product grid). KIKI Studio stores its kind and settings;
  // the host's renderPlugin draws it. Without a host it shows as a labelled placeholder.
  // A search box: visitors find pages and items as they type (results under the box)
  z.object({
    ...base,
    type: z.literal("search"),
    props: z.object({
      placeholder: z.string().max(80),
      empty: z.string().max(120).optional(), // shown when nothing matches
    }),
  }),
  z.object({
    ...base,
    type: z.literal("plugin"),
    props: z.object({
      kind: z.string().min(1).max(60),
      settings: z.record(z.string(), PluginValueSchema),
    }),
  }),
]);

// ---------- Pages and the whole document ----------
export const PageSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),   // e.g. "/" or "/about"; an item page's ends with "/:item" (e.g. "/team/:item")
  // An item page: the same page shown for every item of this collection, at /team/<the item's name>
  collection: z.string().max(40).optional(),
  rootId: z.string(), // the top container node of this page
  // How the page shows in search results and link previews (blank = the site's usual title and description)
  seo: z.object({
    title: z.string().max(70).optional(), description: z.string().max(170).optional(), image: z.string().max(1000).optional(),
    noindex: z.boolean().optional(), // hide this page from search engines (and leave it out of the sitemap)
  }).optional(),
  // Password-protected: visitors see a password screen (with this hint) until they type the password, which the
  // host keeps (never in the design). Not for the home page or item pages.
  lock: z.object({ hint: z.string().max(120).optional() }).optional(),
  // This page's music: its own song, or none (blank = the site's music, if it plays on this page)
  music: z.union([z.literal("off"), z.object({ src: z.string().max(1000) })]).optional(),
});

export const DesignDocumentSchema = z.object({
  version: z.literal(1), // lets us upgrade old designs safely later
  id: z.string(),
  name: z.string(),
  theme: z.object({
    primaryColor: z.string(),
    fontFamily: z.string(), // the main (body) font
    headingFont: z.string().max(300).optional(), // headings' font (blank = the main font)
    loader: z.enum(["none", "bar", "splash"]).optional(), // a loading bar, or a splash screen with the name, as pages open
    motion: z.enum(MOTION_LEVELS).optional(), // the last site-wide motion style chosen (each block can still be changed)
    // The site's text styles (only the ones changed from the defaults are stored; see typography.ts)
    textStyles: z.partialRecord(z.enum(TEXT_STYLE_KEYS), TextStyleSchema.partial()).optional(),
    // The site's colors (swatches). Blocks use one as "$<id>" in any color, so changing it changes them all.
    // "$brand" is always the brand color (primaryColor); without this list, swatches come from the site's look.
    swatches: z.array(z.object({ id: z.string().max(30).regex(/^[a-z][a-z0-9-]*$/), name: z.string().max(40), value: z.string().max(40) })).max(24).optional(),
    // Privacy: ask visitors before loading outside content (videos, maps, embeds) that can set cookies; they see a
    // card with a Load button instead, until they agree (once, or for the whole site)
    privacy: z.object({ askFirst: z.boolean() }).optional(),
    // Background music: starts on the visitor's first tap (browsers don't allow sound before that) or only from
    // the ♪ button, which is always there to pause it. On every page, or only the pages listed.
    music: z
      .object({
        src: z.string().max(1000),
        volume: z.number().min(0).max(100),
        loop: z.boolean(),
        start: z.enum(["tap", "button"]),
        pages: z.union([z.literal("all"), z.array(z.string()).max(100)]),
      })
      .optional(),
    // Quick contact: round buttons that stay in a bottom corner of every page (call, WhatsApp, text, email, a link
    // such as booking, back to the top), on every screen or only phones, icon only or with words
    contactButtons: z.object({
      buttons: z.array(z.object({
        kind: z.enum(CONTACT_KINDS),
        value: z.string().max(500), // a phone number, an email address, or a link ("#/book", "https://…"); "top" needs none
        label: z.string().max(40).optional(), // blank = the usual words ("Call us"…)
      })).max(4),
      side: z.enum(["right", "left"]),
      show: z.enum(["all", "phones"]),
      look: z.enum(["round", "words"]),
    }).optional(),
    // Sound effects, made in the browser (no files): on clicks, on hovering buttons, when pop-ups open
    sounds: z
      .object({ click: SoundSchema.optional(), hover: SoundSchema.optional(), popup: SoundSchema.optional(), volume: z.number().min(0).max(100) })
      .optional(),
  }),
  targets: z.object({ web: z.boolean(), desktop: z.boolean(), mobile: z.boolean() }),
  pages: z.array(PageSchema).min(1),
  // Reusable components: each original's blocks live in `nodes` (not on any page); pages hold copies
  components: z.array(z.object({ id: z.string(), name: z.string().max(60), rootId: z.string() })).max(200).optional(),
  // Collections: lists of things (team members, services, testimonials…) shown by collection list blocks
  collections: z.array(z.object({
    id: z.string().max(40),
    name: z.string().max(60),
    fields: z.array(z.object({ key: z.string().max(40).regex(/^[a-z][a-z0-9_]*$/), label: z.string().max(60), type: z.enum(FIELD_TYPES) })).min(1).max(20),
    items: z.array(z.object({
      id: z.string().max(40),
      values: z.record(z.string(), z.string().max(5000)),
      slug: z.string().max(80).regex(/^[a-z0-9][a-z0-9-]*$/).optional(), // its page's address (blank = from its first text field)
    })).max(500),
  })).max(20).optional(),
  // A/B tests: a block (nodeId, on a page) and its B version (variantId, kept off the page like a component original);
  // visitors see one or the other, and the goal (clicks in the block, a form sent, or reaching a page) is counted
  experiments: z.array(z.object({
    id: z.string().max(40),
    name: z.string().max(80),
    nodeId: z.string(),
    variantId: z.string(),
    goal: z.enum(["click", "form", "page"]),
    goalPage: z.string().max(200).optional(), // the page's address, for "page"
    startedAt: z.string().max(40),
  })).max(20).optional(),
  // Redirects: old addresses ("/specials", or "/blog/*" for everything under it) and where they go now (an address,
  // "/news/*" carrying the rest along, or another website). Added by themselves when a page's address changes.
  redirects: z.array(z.object({ from: z.string().max(300).regex(/^\/[^\s<>"'\\*]*(\/\*)?$/), to: z.string().max(500) })).max(200).optional(),
  // The page shown for addresses that aren't anything (instead of the host's plain "Not found")
  notFoundPage: z.string().max(60).optional(),
  // Languages: the main one (what the design is written in) and up to 10 more, served at /<code>/…
  languages: z.object({ main: z.string().max(10), others: z.array(z.string().max(10)).max(10) }).optional(),
  // Each language's words, by block ID and field ("items.2.q"), and pages' names and search texts
  translations: z.record(z.string().max(10), z.object({
    nodes: z.record(z.string(), z.record(z.string().max(200), z.string().max(5000))),
    pages: z.record(z.string(), z.object({ name: z.string().max(60), title: z.string().max(70), description: z.string().max(170) }).partial()),
    // Collection items' words, by "<collection id>/<item id>" and field
    items: z.record(z.string(), z.record(z.string().max(40), z.string().max(5000))).optional(),
    // Site-wide words that aren't in a block, by key (the quick contact buttons' words: "contact.call"…)
    site: z.record(z.string().max(60), z.string().max(200)).optional(),
  })).optional(),
  nodes: z.record(z.string(), NodeSchema), // every node, looked up by ID
});

// ---------- TypeScript types generated FROM the schemas ----------
export type Style = z.infer<typeof StyleSchema>;
export type MobileStyle = NonNullable<Style["mobile"]>;
export type DesignNode = z.infer<typeof NodeSchema>;
export type NodeType = DesignNode["type"];
export type Page = z.infer<typeof PageSchema>;
export type DesignDocument = z.infer<typeof DesignDocumentSchema>;
export type PluginNode = Extract<DesignNode, { type: "plugin" }>;
export type MenuNode = Extract<DesignNode, { type: "menu" }>;
export type ImageNode = Extract<DesignNode, { type: "image" }>;
export type FaqNode = Extract<DesignNode, { type: "faq" }>;
export type PlansNode = Extract<DesignNode, { type: "plans" }>;
export type SlideshowNode = Extract<DesignNode, { type: "slideshow" }>;
export type CountdownNode = Extract<DesignNode, { type: "countdown" }>;
export type MenuItem = z.infer<typeof MenuItemSchema>;
export type MenuVariant = (typeof MENU_VARIANTS)[number];
export type ButtonNode = Extract<DesignNode, { type: "button" }>;
export type SearchNode = Extract<DesignNode, { type: "search" }>;
export type ContainerNode = Extract<DesignNode, { type: "container" }>;
export type Popup = NonNullable<ContainerNode["props"]["popup"]>;
export type Animation = NonNullable<Style["animate"]>;
export type SocialNode = Extract<DesignNode, { type: "social" }>;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];
export type Sound = (typeof SOUNDS)[number];
export type FormNode = Extract<DesignNode, { type: "form" }>;
export type FormField = FormNode["props"]["fields"][number];
export type Collection = NonNullable<DesignDocument["collections"]>[number];
export type CollectionField = Collection["fields"][number];
export type CollectionItem = Collection["items"][number];
export type CollectionNode = Extract<DesignNode, { type: "collection" }>;
export type Experiment = NonNullable<DesignDocument["experiments"]>[number];
export type Component = NonNullable<DesignDocument["components"]>[number];
export type ComponentNode = Extract<DesignNode, { type: "component" }>;
export type Override = z.infer<typeof OverrideSchema>;
export type Music = NonNullable<DesignDocument["theme"]["music"]>;
export type Sounds = NonNullable<DesignDocument["theme"]["sounds"]>;
export type PluginSettings = PluginNode["props"]["settings"];