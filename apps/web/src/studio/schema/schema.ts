import { z } from "zod";

export const ANIMATIONS = ["fade", "slide-up", "slide-down", "slide-left", "slide-right", "zoom", "blur"] as const;
export const BUTTON_VARIANTS = ["solid", "outline", "soft", "ghost", "gradient", "link"] as const;

export const StyleSchema = z.object({
    color: z.string().optional(),
    backgroundColor: z.string().optional(),
    fontSize: z.number().optional(),
    fontWeight: z.number().optional(),
    lineHeight: z.number().optional(),
    textAlign: z.enum(["left", "right", "center", "justify"]).optional(),
    // Spacing
    padding: z.number().optional(),
    paddingX: z.number().optional(), // left + right (overrides padding)
    paddingY: z.number().optional(), // top + bottom (overrides padding)
    // Shape
    borderRadius: z.number().optional(),
    borderWidth: z.number().optional(),
    borderColor: z.string().optional(),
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
    // Fade/slide/zoom in as it scrolls into view (and optionally out as it leaves)
    animate: z
      .object({
        effect: z.enum(ANIMATIONS),
        duration: z.number().min(100).max(4000).optional(), // ms
        delay: z.number().min(0).max(4000).optional(), // ms
        out: z.boolean().optional(), // also fade out when scrolling past
      })
      .optional(),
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
};

// ---------- Nodes: each block type and its own props ----------
export const NodeSchema = z.discriminatedUnion("type", [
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
    }),
  }),
  z.object({
    ...base,
    type: z.literal("text"),
    props: z.object({ text: z.string() }),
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
      iconAfter: z.boolean().optional(),
      hover: z.enum(["none", "lift", "grow", "glow", "shine"]).optional(),
      fullWidth: z.boolean().optional(),
      opens: z.string().max(60).optional(), // the id of a pop-up section this button opens
    }),
  }),
  z.object({
    ...base,
    type: z.literal("image"),
    props: z.object({ src: z.string(), alt: z.string() }),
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
  // A progress bar ("Skills 80%", "Goal: 60% raised"), which fills as it scrolls into view
  z.object({
    ...base,
    type: z.literal("progress"),
    props: z.object({ label: z.string().max(120), value: z.number().min(0).max(100), showValue: z.boolean().optional() }),
  }),
  // A block the HOST app provides (e.g. a live product grid). KIKI Studio stores its kind and settings;
  // the host's renderPlugin draws it. Without a host it shows as a labelled placeholder.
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
  path: z.string(),   // e.g. "/" or "/about"
  rootId: z.string(), // the top container node of this page
});

export const DesignDocumentSchema = z.object({
  version: z.literal(1), // lets us upgrade old designs safely later
  id: z.string(),
  name: z.string(),
  theme: z.object({
    primaryColor: z.string(),
    fontFamily: z.string(),
    loader: z.enum(["none", "bar", "splash"]).optional(), // a loading bar, or a splash screen with the name, as pages open
  }),
  targets: z.object({ web: z.boolean(), desktop: z.boolean(), mobile: z.boolean() }),
  pages: z.array(PageSchema).min(1),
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
export type MenuItem = z.infer<typeof MenuItemSchema>;
export type MenuVariant = (typeof MENU_VARIANTS)[number];
export type ButtonNode = Extract<DesignNode, { type: "button" }>;
export type ContainerNode = Extract<DesignNode, { type: "container" }>;
export type Popup = NonNullable<ContainerNode["props"]["popup"]>;
export type Animation = NonNullable<Style["animate"]>;
export type PluginSettings = PluginNode["props"]["settings"];