/**
 * Ready-made page sections people add one at a time ("Add section"). Each one is built with the page's own
 * colors and font (see paletteFor), so it looks native in any design.
 */
import { OPENING_HOURS, contrast, resolveColor, type DesignDocument } from "@kiki-studio/schema";
import {
  contact, cta, features, reviewCards, footer, gallery, ghostBtn, hero, list, logos, nav, pricing, primaryBtn, split, stats, testimonials, textBlock, cards,
  type Palette,
} from "./blocks";
import { btn, col, h, p, row, type Spec } from "./builder";

export type SectionCategory = "Pop-ups" | "Header" | "Intro" | "About" | "Services" | "Gallery" | "Social proof" | "Pricing" | "Contact" | "Footer";

export interface SectionPreset {
  id: string;
  name: string;
  category: SectionCategory;
  build: (c: Palette, brand: string) => Spec;
}

const MENU_LINKS: Parameters<typeof nav>[2] = [
  ["Home", "#/"],
  ["Services", "#/", [["All services", "#/"], ["Prices", "#/"], ["Gift cards", "#/"]]],
  ["About", "#/"],
  ["Contact", "#/"],
];

const photo = (seed: string) => `https://picsum.photos/seed/${seed}/1200/800`;

/** The page's look as a palette: its brand color and font, on its own light or dark background. */
export function paletteFor(doc: DesignDocument, pageId?: string): Palette {
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0];
  const root = page ? doc.nodes[page.rootId] : undefined;
  const bg = resolveColor(doc, root?.style.backgroundColor) ?? "#ffffff"; // a site color ("$background") as its color
  const dark = luminance(bg) < 0.4;
  return {
    primary: doc.theme.primaryColor,
    onPrimary: luminance(doc.theme.primaryColor) > 0.6 ? "#111111" : "#ffffff",
    bg,
    surface: dark ? mix(bg, "#ffffff", 0.06) : mix(bg, "#0f172a", 0.035),
    text: resolveColor(doc, root?.style.color) ?? (dark ? "#f8fafc" : "#111827"),
    muted: dark ? "#a1a1aa" : "#6b7280",
    font: doc.theme.fontFamily,
    radius: 10,
  };
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((x) => x + x).join("") : h.padEnd(6, "0").slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as [number, number, number];
}
function luminance(hex: string): number {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
function mix(a: string, b: string, t: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, "0")).join("");
}

/** A pop-up: a section that opens over the page (see the Pop-up settings). */
function popupSpec(c: Palette, o: { name: string; title: string; text: string; button: string; opens: "button" | "delay" | "leave"; delay?: number; position?: "center" | "bottom" | "corner"; size?: "small" | "medium" }): Spec {
  const bottom = o.position === "bottom";
  return col(
    [
      h(o.title, 2, { fontSize: bottom ? 22 : 30, fontWeight: 800, color: c.text, textAlign: "center" }),
      p(o.text, { color: c.muted, textAlign: "center", fontSize: 16 }),
      { ...btn(o.button, "#/", {}), props: { label: o.button, href: "#/", variant: "solid", shape: "pill", size: "large", hover: "lift" } },
    ],
    { backgroundColor: c.bg, padding: bottom ? 24 : 40, borderRadius: 16 },
    { gap: 14, align: "center", popup: { name: o.name, opens: o.opens, delay: o.delay, once: o.opens !== "button", size: o.size ?? "medium", position: o.position ?? "center" } },
  );
}

export const sectionPresets: SectionPreset[] = [
  // Pop-ups
  { id: "popup-offer", name: "Pop-up: special offer", category: "Pop-ups",
    build: (c) => popupSpec(c, { name: "Special offer", title: "Get 10% off your first visit", text: "Join our list and we'll email your code.", button: "Claim my offer", opens: "delay", delay: 6 }) },
  { id: "popup-newsletter", name: "Pop-up: before you go", category: "Pop-ups",
    build: (c) => popupSpec(c, { name: "Before you go", title: "Before you go…", text: "Get news, offers and first dibs on new things.", button: "Keep me posted", opens: "leave", size: "small" }) },
  { id: "popup-announcement", name: "Pop-up: announcement bar", category: "Pop-ups",
    build: (c) => popupSpec(c, { name: "Announcement", title: "Now open on Sundays!", text: "Book your weekend visit online.", button: "Book now", opens: "delay", delay: 2, position: "bottom" }) },
  { id: "popup-button", name: "Pop-up: opens from a button", category: "Pop-ups",
    build: (c) => popupSpec(c, { name: "More info", title: "Here's how it works", text: "Explain something without leaving the page. Connect any button to this pop-up.", button: "Got it", opens: "button" }) },

  // Header
  { id: "announcement-bar", name: "Announcement bar (top of every page)", category: "Header",
    build: (c) => {
      // White or black, whichever has more contrast on the brand color (the site check's measure; one of
      // them always reaches 4.5:1)
      const onBrand = contrast(rgb(c.primary), [255, 255, 255]) >= contrast(rgb(c.primary), [0, 0, 0]) ? "#ffffff" : "#000000";
      return row([
        p("🎉 Holiday hours: we're open until 9pm all week.", { color: onBrand, fontSize: 14, fontWeight: 600, textAlign: "center" }),
        { ...btn("See hours →", "#/", {}), props: { label: "See hours →", href: "#/", variant: "link" }, style: { color: onBrand, fontSize: 14 } },
      ], { backgroundColor: "$brand", color: onBrand, paddingY: 10, paddingX: 48 }, { gap: 12, align: "center", justify: "center", everyPage: "top", dismiss: true });
    } },
  { id: "ticker-banner", name: "Scrolling banner", category: "Header",
    build: (c) => {
      const onBrand = contrast(rgb(c.primary), [255, 255, 255]) >= contrast(rgb(c.primary), [0, 0, 0]) ? "#ffffff" : "#000000";
      return col([
        { type: "ticker", props: { items: ["Now booking for next week", "Gift cards available", "Free parking on site", "Walk-ins welcome"], separator: "star", speed: "normal", direction: "left", uppercase: true },
          style: { color: onBrand, fontSize: 16, fontWeight: 700, letterSpacing: 0.06 }, children: [] },
      ], { backgroundColor: "$brand", color: onBrand, paddingY: 12 }, { gap: 0 });
    } },
  // Header
  { id: "nav", name: "Menu: Classic", category: "Header",
    build: (c, brand) => nav(c, brand, MENU_LINKS, ["Book now", "#/"]) },
  { id: "nav-centered", name: "Menu: Centered", category: "Header",
    build: (c, brand) => nav(c, brand, MENU_LINKS, undefined, { variant: "centered" }) },
  { id: "nav-pill", name: "Menu: Pill", category: "Header",
    build: (c, brand) => nav(c, brand, MENU_LINKS, ["Book now", "#/"], { variant: "pill", sticky: true }) },
  { id: "nav-underline", name: "Menu: Underline", category: "Header",
    build: (c, brand) => nav(c, brand, MENU_LINKS, ["Contact us", "#/"], { variant: "underline" }) },
  { id: "nav-bold", name: "Menu: Bold", category: "Header",
    build: (c, brand) => nav(c, brand, MENU_LINKS, ["Book now", "#/"], { variant: "bold" }) },
  { id: "nav-side", name: "Menu: Side of the page", category: "Header",
    build: (c, brand) => nav(c, brand, MENU_LINKS, ["Book now", "#/"], { placement: "side", bg: c.surface }) },
  { id: "nav-burger", name: "Menu: Hamburger only", category: "Header",
    build: (c, brand) => nav(c, brand, MENU_LINKS, ["Book now", "#/"], { hamburger: "always" }) },

  // Intro
  { id: "hero-center", name: "Big headline", category: "Intro",
    build: (c) => hero(c, { eyebrow: "Welcome", title: "A headline that says what you do", text: "One or two sentences about who you help and why people love coming to you.",
      actions: [primaryBtn(c, "Get started"), ghostBtn(c, "Learn more")] }) },
  { id: "hero-split", name: "Headline with photo", category: "Intro",
    build: (c) => hero(c, { layout: "split", title: "Made for you, by people who care", text: "Tell visitors what makes you different, in plain words.",
      actions: [primaryBtn(c, "Book now")], image: photo("kiki-hero") }) },
  { id: "hero-photo", name: "Headline over a big photo", category: "Intro",
    build: (c) => hero(c, { title: "Your best photo, front and center", text: "A short line that invites people in.", actions: [primaryBtn(c, "See what we offer")],
      image: photo("kiki-wide") }) },

  { id: "hero-bg", name: "Headline over a photo background", category: "Intro",
    build: (c) => col(
      [col([
        h("Your best photo, behind your words", 1, { fontSize: 54, fontWeight: 800, lineHeight: 1.1, color: "#ffffff", textAlign: "center" }),
        p("A short line that invites people in.", { fontSize: 20, color: "#f1f5f9", textAlign: "center", maxWidth: 620 }),
        { ...btn("Book now", "#/"), props: { label: "Book now", href: "#/", variant: "solid", shape: "pill", size: "large", hover: "lift" } },
      ], { maxWidth: 900 }, { gap: 22, align: "center" })],
      { backgroundImage: photo("kiki-bg-hero"), overlay: 45, paddingY: 140, paddingX: 24, minHeight: 520 },
      { gap: 0, justify: "center" },
    ) },

  // About
  { id: "about-split", name: "Story with photo", category: "About",
    build: (c) => split(c, { eyebrow: "Our story", title: "How we got started", text: "Share where you began, what you believe in and the people behind the business. Visitors love a real story.",
      image: photo("kiki-story") }) },
  { id: "about-split-rev", name: "Photo with story", category: "About",
    build: (c) => split(c, { title: "What we stand for", text: "Write about your values, your craft or your community.", image: photo("kiki-values"), reverse: true, bg: c.surface }) },
  { id: "about-text", name: "Text only", category: "About",
    build: (c) => textBlock(c, { eyebrow: "About us", title: "A few words about us", paragraphs: ["Tell your story in a couple of short paragraphs.", "Keep it friendly and simple."] }) },
  { id: "story-timeline", name: "Our story (timeline)", category: "About",
    build: (c) => col([col([
      h("Our story", 2, { fontSize: 34, fontWeight: 800, color: c.text }),
      { type: "steps", props: { look: "timeline", marker: "dot", accent: true, items: [
        { label: "2015", title: "Where it started", text: "One small room, one big idea, and a lot of coffee." },
        { label: "2018", title: "Our first real home", text: "We moved into the space you know today and grew the team." },
        { label: "2022", title: "Growing together", text: "Thousands of happy customers later, we added new services." },
        { label: "Today", title: "Still just getting started", text: "Thank you for being part of the story." },
      ] }, style: { color: c.text }, children: [] },
    ], { maxWidth: 720 }, { gap: 28 })], { backgroundColor: c.surface, paddingY: 80, paddingX: 24 }, { gap: 0 }) },
  { id: "stats", name: "Numbers", category: "About",
    build: (c) => stats(c, { items: [["10+", "Years in business"], ["2,000", "Happy customers"], ["4.9★", "Average rating"]], bg: c.surface }) },

  // Services
  { id: "features", name: "Three highlights", category: "Services",
    build: (c) => features(c, { title: "Why people choose us", items: [
      { icon: "★", title: "Quality first", text: "Explain what you do better than anyone." },
      { icon: "♥", title: "Friendly team", text: "Introduce the people customers will meet." },
      { icon: "⏱", title: "Easy booking", text: "Book online in a minute, any time." },
    ] }) },
  { id: "how-it-works", name: "How it works (3 steps)", category: "Services",
    build: (c) => col([col([
      h("How it works", 2, { fontSize: 34, fontWeight: 800, color: c.text, textAlign: "center" }),
      p("Getting started is easy.", { color: c.muted, textAlign: "center" }),
      { type: "steps", props: { look: "row", marker: "number", accent: true, items: [
        { title: "Book online", text: "Choose a time that suits you. It takes under a minute." },
        { title: "Come see us", text: "We'll take care of everything from the moment you arrive." },
        { title: "Enjoy the results", text: "Leave happy, and book your next visit whenever you like." },
      ] }, style: { color: c.text }, children: [] },
    ], { maxWidth: 1000 }, { gap: 28 })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 }) },
  { id: "why-us", name: "Why choose us (checklist)", category: "Services",
    build: (c) => col([col([
      h("Why choose us", 2, { fontSize: 34, fontWeight: 800, color: c.text, textAlign: "center" }),
      p("Everything you'd expect, and a few things you wouldn't.", { color: c.muted, textAlign: "center" }),
      { type: "list", props: { items: ["Free consultation", "Upfront, honest prices", "Same-week appointments", "Friendly, trained team", "Satisfaction guaranteed", "Easy online booking"],
        marker: "check", circle: true, accent: true, columns: 2, spacing: "roomy" }, style: { color: c.text, fontSize: 18 }, children: [] },
    ], { maxWidth: 760 }, { gap: 18 })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 }) },
  { id: "cards", name: "Service cards", category: "Services",
    build: (c) => cards(c, { title: "What we offer", items: [
      { image: photo("kiki-s1"), title: "First service", text: "A short description.", meta: "From $40" },
      { image: photo("kiki-s2"), title: "Second service", text: "A short description.", meta: "From $60" },
      { image: photo("kiki-s3"), title: "Third service", text: "A short description.", meta: "From $80" },
    ] }) },
  { id: "tabs-menu", name: "Tabs: menu by time of day", category: "Services",
    build: (c) => {
      const panel = (items: [string, string, string][]) => col(items.map(([name, desc, price]) =>
        row([col([h(name, 3, { fontSize: 18, color: c.text }), p(desc, { color: c.muted, fontSize: 15 })], {}, { gap: 4 }), p(price, { fontWeight: 700, color: c.text })],
          { paddingY: 10 }, { justify: "between", align: "start", wrap: false })), {}, { gap: 4 });
      return col([
        h("Our menu", 2, { fontSize: 34, fontWeight: 800, color: c.text, textAlign: "center" }),
        col([
          panel([["Avocado toast", "Sourdough, chili, lime", "$12"], ["Pancake stack", "Maple, berries, whipped butter", "$11"], ["Morning bowl", "Granola, yogurt, honey", "$9"]]),
          panel([["Club sandwich", "Turkey, bacon, tomato, fries", "$15"], ["Garden salad", "Greens, feta, citrus dressing", "$13"], ["Soup of the day", "With fresh bread", "$8"]]),
          panel([["Steak frites", "Sirloin, herb butter, fries", "$28"], ["Roast salmon", "Greens, lemon, new potatoes", "$24"], ["Mushroom risotto", "Parmesan, thyme", "$19"]]),
        ], {}, { gap: 0, tabs: { labels: ["Breakfast", "Lunch", "Dinner"] } }),
      ], { backgroundColor: c.bg, paddingY: 72, paddingX: 24, maxWidth: 760 }, { gap: 24 });
    } },
  { id: "menu-list", name: "Price list", category: "Services",
    build: (c) => list(c, { title: "Prices", groups: [{ name: "Popular", rows: [
      { title: "First item", text: "What's included", right: "$25" },
      { title: "Second item", text: "What's included", right: "$40" },
      { title: "Third item", text: "What's included", right: "$55" },
    ] }] }) },

  { id: "video", name: "Video", category: "Gallery",
    build: (c) => col([col([
      h("See us in action", 2, { fontSize: 36, fontWeight: 800, color: c.text, textAlign: "center" }),
      p("A minute-long look behind the scenes.", { color: c.muted, textAlign: "center" }),
      { type: "video", props: { url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", title: "Behind the scenes" }, style: { borderRadius: c.radius * 1.5 }, children: [] },
    ], { maxWidth: 960 }, { gap: 18, align: "center" })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 }) },

  // Gallery
  { id: "before-after", name: "Before and after", category: "Gallery",
    build: (c) => {
      const pair = (seed: string, what: string) => ({ type: "compare" as const, props: {
        before: `https://picsum.photos/seed/${seed}/1200/900?grayscale`, beforeAlt: `${what} before`,
        after: `https://picsum.photos/seed/${seed}/1200/900`, afterAlt: `${what} after`,
        beforeLabel: "Before", afterLabel: "After", start: 50, ratio: "4:3" }, style: { flex: 1, minWidth: 280, borderRadius: c.radius * 1.5 }, children: [] });
      return col([col([
        h("Before and after", 2, { fontSize: 36, fontWeight: 800, color: c.text, textAlign: "center" }),
        p("Drag the handle to see the difference.", { color: c.muted, textAlign: "center" }),
        row([pair("kiki-ba1", "The first project"), pair("kiki-ba2", "The second project")], {}, { gap: 24, stackOnMobile: true }),
      ], { maxWidth: 1120 }, { gap: 18 })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 });
    } },
  { id: "slideshow", name: "Photo slideshow", category: "Gallery",
    build: (c) => col([
      { type: "slideshow", props: { ratio: "16:9", autoplay: 5, arrows: true, dots: true,
        slides: [1, 2, 3, 4].map((n) => ({ src: photo(`kiki-slideshow-${n}`), alt: `Slide ${n}`, caption: n === 1 ? "Add your own photos and captions" : undefined })) },
        style: { maxWidth: 1120, borderRadius: c.radius * 1.5 }, children: [] },
    ], { backgroundColor: c.bg, paddingY: 56, paddingX: 24 }, { gap: 0 }) },
  { id: "slideshow-row", name: "Photo carousel (3 at a time)", category: "Gallery",
    build: (c) => col([
      h("Our work", 2, { fontSize: 32, fontWeight: 800, color: c.text, textAlign: "center" }),
      { type: "slideshow", props: { ratio: "4:3", autoplay: 0, arrows: true, dots: true, perView: 3,
        slides: [1, 2, 3, 4, 5, 6].map((n) => ({ src: photo(`kiki-carousel-${n}`), alt: `Our work ${n}` })) },
        style: { maxWidth: 1120, borderRadius: c.radius }, children: [] },
    ], { backgroundColor: c.surface, paddingY: 64, paddingX: 24 }, { gap: 24 }) },
  { id: "countdown", name: "Countdown to a big day", category: "Intro",
    build: (c) => col([
      h("Something big is coming", 2, { fontSize: 34, fontWeight: 800, color: c.text, textAlign: "center" }),
      { type: "countdown", props: { to: new Date(Date.now() + 14 * 86_400_000).toISOString(), label: "Until the doors open", done: "We're open! Come see us.", look: "boxes" },
        style: { color: c.text }, children: [] },
      primaryBtn(c, "Get notified", "#/"),
    ], { backgroundColor: c.surface, paddingY: 72, paddingX: 24 }, { gap: 24, align: "center" }) },
  { id: "gallery-masonry", name: "Photo wall (masonry)", category: "Gallery",
    build: (c) => col([col([
      h("Our work", 2, { fontSize: 34, fontWeight: 800, color: c.text, textAlign: "center" }),
      p("Tap any photo to see it bigger.", { color: c.muted, textAlign: "center" }),
      { type: "gallery", props: {
        photos: [[1200, 800], [800, 1200], [1000, 1000], [800, 1100], [1200, 900], [900, 1200], [1200, 800], [1000, 1250]].map(([w, hh], i) => ({ src: `https://picsum.photos/seed/kiki-wall-${i + 1}/${w}/${hh}`, alt: `Our work ${i + 1}` })),
        layout: "masonry", columns: 3, ratio: "4:3", gap: 14, radius: Math.min(40, c.radius), lightbox: true, captions: "none" }, style: {}, children: [] },
    ], { maxWidth: 1120 }, { gap: 18 })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 }) },
  { id: "gallery", name: "Photo gallery (tap to enlarge)", category: "Gallery",
    build: (c) => gallery(c, { title: "Gallery", images: ["kiki-g1", "kiki-g2", "kiki-g3", "kiki-g4", "kiki-g5", "kiki-g6"].map(photo) }) },

  // Social proof
  { id: "testimonials", name: "Customer quotes", category: "Social proof",
    build: (c) => testimonials(c, { title: "What customers say", items: [
      { quote: "The best experience I've had. I'll be back!", name: "A happy customer" },
      { quote: "Friendly, professional and easy to book.", name: "A regular" },
      { quote: "I recommend them to everyone I know.", name: "A loyal fan" },
    ], bg: c.surface }) },
  { id: "reviews-slider", name: "Reviews slider (swipe)", category: "Social proof",
    build: (c) => reviewCards(c, { title: "Loved by our customers", slider: 3, bg: c.surface, items: [
      ["The best experience I've had in years. Friendly, on time, and the results speak for themselves.", "Jamie R.", "Customer since 2024"],
      ["Easy to book, lovely people, and they remembered exactly what I liked.", "Priya S.", "Regular"],
      ["I recommend them to everyone. Worth every penny.", "Marcus L.", "First visit"],
      ["Spotless, welcoming and genuinely caring. Five stars isn't enough.", "Elena V.", "Customer since 2023"],
      ["They went above and beyond for us. We'll be back for sure.", "Tom & Ana", "Happy couple"],
      ["Great value and even better service. My new favorite place.", "Chris D.", "Local"],
    ] }) },
  { id: "big-quote", name: "One big testimonial", category: "Social proof",
    build: (c) => col([
      { type: "quote", props: { quote: "They took the time to understand exactly what I wanted, and the result was better than I imagined. I tell everyone about them.", name: "Alex Morgan", role: "Customer since 2023", stars: 5, look: "big" },
        style: { color: c.text }, children: [] },
    ], { backgroundColor: c.surface, paddingY: 88, paddingX: 24 }, { gap: 0, align: "center" }) },
  { id: "logos", name: "As seen in", category: "Social proof",
    build: (c) => logos(c, { label: "As featured in", names: ["Local News", "City Magazine", "Best of 2026", "Neighborhood Guide"] }) },

  // Pricing
  { id: "pricing", name: "Price plans", category: "Pricing",
    build: (c) => pricing(c, { title: "Simple pricing", subtitle: "Pick what suits you.", tiers: [
      { name: "Basic", price: "$29", period: "/month", features: ["One thing", "Another thing"], cta: "Choose Basic" },
      { name: "Popular", price: "$59", period: "/month", features: ["Everything in Basic", "More things", "Priority booking"], featured: true, cta: "Choose Popular" },
      { name: "Premium", price: "$99", period: "/month", features: ["Everything in Popular", "The best extras"], cta: "Choose Premium" },
    ] }) },
  { id: "pricing-yearly", name: "Price plans (monthly / yearly switch)", category: "Pricing",
    build: (c) => pricing(c, { title: "Plans for every budget", subtitle: "Pay monthly, or yearly and get two months free.", yearly: { save: "2 months free" }, tiers: [
      { name: "Starter", price: "$19", yearly: "$190", period: "/month", features: ["The essentials", "Email support"], cta: "Choose Starter" },
      { name: "Plus", price: "$39", yearly: "$390", period: "/month", features: ["Everything in Starter", "Priority booking", "Members' discounts"], featured: true, cta: "Choose Plus" },
      { name: "Pro", price: "$79", yearly: "$790", period: "/month", features: ["Everything in Plus", "Unlimited visits", "A personal contact"], cta: "Choose Pro" },
    ] }) },

  // Contact
  { id: "cta", name: "Call to action", category: "Contact",
    build: (c) => cta(c, { title: "Ready when you are", text: "Book online in a minute.", button: ["Book now", "#/"], bg: c.primary, color: c.onPrimary }) },
  { id: "contact-form", name: "Contact form", category: "Contact",
    build: (c) => col([row([
      col([
        h("Get in touch", 2, { fontSize: 36, fontWeight: 800, color: c.text }),
        p("Questions, bookings or special requests: send us a message and we'll get back to you within a day.", { color: c.muted, fontSize: 18 }),
        p("hello@yourbusiness.com · (555) 123-4567", { color: c.muted }),
      ], { flex: 1, minWidth: 280 }, { gap: 14 }),
      { type: "form", props: { title: "Contact us", fields: [
        { id: "name", label: "Your name", type: "name", required: true }, { id: "email", label: "Email", type: "email", required: true },
        { id: "phone", label: "Phone (optional)", type: "phone" }, { id: "message", label: "How can we help?", type: "message", required: true },
      ], button: "Send message", success: "Thanks! We got your message and will get back to you soon." },
        style: { flex: 1.2, minWidth: 300, backgroundColor: c.surface, padding: 28, borderRadius: c.radius * 1.5 }, children: [] },
    ], { maxWidth: 1120 }, { gap: 48, align: "start", stackOnMobile: true })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 }) },
  { id: "feedback-form", name: "Feedback form (stars)", category: "Contact",
    build: (c) => col([col([
      h("How did we do?", 2, { fontSize: 34, fontWeight: 800, color: c.text, textAlign: "center" }),
      p("Tell us about your visit. It takes a minute, and we read every one.", { color: c.muted, fontSize: 18, textAlign: "center" }),
      { type: "form", props: { title: "Feedback", fields: [
        { id: "stars", label: "Your rating", type: "rating", required: true },
        { id: "liked", label: "What did you enjoy?", type: "multi", options: ["The service", "The quality", "The price", "The place", "The people"] },
        { id: "message", label: "Anything we could do better?", type: "message" },
        { id: "name", label: "Your name (optional)", type: "name" }, { id: "email", label: "Email, if you'd like a reply", type: "email" },
      ], button: "Send feedback", success: "Thank you! Your feedback helps us get better." },
        style: { backgroundColor: c.surface, padding: 28, borderRadius: c.radius * 1.5 }, children: [] },
    ], { maxWidth: 640 }, { gap: 16 })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 }) },
  { id: "map", name: "Map with directions", category: "Contact",
    build: (c) => col([row([
      col([
        h("Find us", 2, { fontSize: 34, fontWeight: 800, color: c.text }),
        p("123 Main Street, Your City", { color: c.muted, fontSize: 18 }),
        p("Tuesday to Saturday, 9am to 6pm", { color: c.muted }),
        { ...btn("Get directions", "https://maps.google.com/?q=123+Main+Street"), props: { label: "Get directions", href: "https://maps.google.com/?q=123+Main+Street", variant: "outline", shape: "pill", icon: "↗", iconAfter: true } },
      ], { flex: 1, minWidth: 280 }, { gap: 14, justify: "center" }),
      { type: "map", props: { address: "123 Main Street", zoom: 15 }, style: { flex: 1.4, minWidth: 300, height: 380, borderRadius: c.radius * 1.5 }, children: [] },
    ], { maxWidth: 1120 }, { gap: 40, align: "center", stackOnMobile: true })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 }) },
  { id: "hours", name: "Opening hours (today highlighted)", category: "Contact",
    build: (c) => col([col([
      h("Opening hours", 2, { fontSize: 34, fontWeight: 800, color: c.text, textAlign: "center" }),
      p("Walk-ins welcome; booking ahead guarantees your spot.", { color: c.muted, textAlign: "center" }),
      { type: "table", props: { rows: OPENING_HOURS.map((r) => [...r]), headerCol: true, look: "lines", alignLast: true, today: true, caption: "Opening hours" },
        style: { color: c.text, fontSize: 17 }, children: [] },
    ], { maxWidth: 520 }, { gap: 16 })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 }) },
  { id: "compare", name: "Plans compared (table)", category: "Pricing",
    build: (c) => col([col([
      h("Compare plans", 2, { fontSize: 34, fontWeight: 800, color: c.text, textAlign: "center" }),
      { type: "table", props: { rows: [["", "Basic", "Plus", "Pro"], ["Price a month", "$29", "$59", "$99"], ["Visits a month", "4", "8", "Unlimited"], ["Guest passes", "—", "1", "4"], ["Personal coaching", "—", "—", "✓"]], headerRow: true, headerCol: true, look: "striped", caption: "Plans compared" },
        style: { color: c.text }, children: [] },
    ], { maxWidth: 860 }, { gap: 24 })], { backgroundColor: c.bg, paddingY: 80, paddingX: 24 }, { gap: 0 }) },
  { id: "policies", name: "Policies (returns, cancellations, privacy)", category: "About",
    build: (c) => {
      const part = (title: string, text: string): Spec[] => [h(title, 2, { fontSize: 26, fontWeight: 700, color: c.text, paddingY: 8 }), p(text, { color: c.muted, fontSize: 17 })];
      return col([col([
        { type: "toc", props: { title: "On this page", depth: "h2", numbered: true, look: "box" }, style: { color: c.text }, children: [] },
        ...part("Returns and refunds", "Write your returns policy here: how long people have to return something, what condition it must be in, and how and when refunds are paid."),
        ...part("Cancellations and changes", "Explain how to cancel or change a booking or order, how much notice you need, and whether any fee applies."),
        ...part("Payments", "Say which payment methods you take, when payment is due, and whether you ask for a deposit."),
        ...part("Privacy", "Describe what details you collect (like names, emails and phone numbers), why you need them, and how people can ask you to delete them."),
        ...part("Questions", "Tell people how to reach you about any of these policies: your email, phone number or the contact form."),
      ], { maxWidth: 760 }, { gap: 14, align: "stretch" })], { backgroundColor: c.bg, paddingY: 72, paddingX: 24 }, { gap: 0 });
    } },
  { id: "faq", name: "Questions & answers", category: "Contact",
    build: (c) => col([
      h("Questions? We've got answers", 2, { fontSize: 32, fontWeight: 800, color: c.text, textAlign: "center" }),
      { type: "faq", props: { look: "cards", openFirst: true, items: [
        { q: "Do I need to book ahead?", a: "Booking ahead guarantees your spot, but walk-ins are always welcome when we have room." },
        { q: "What's your cancellation policy?", a: "Cancel or change up to 24 hours before at no charge." },
        { q: "Do you offer gift cards?", a: "Yes! Gift cards are sent by email in seconds and never expire." },
        { q: "Where can I park?", a: "Free parking is right behind the building." },
      ] }, style: { maxWidth: 760, color: c.text }, children: [] },
    ], { backgroundColor: c.bg, paddingY: 72, paddingX: 24 }, { gap: 28, align: "center" }) },
  { id: "social", name: "Follow us", category: "Contact",
    build: (c) => col([
      h("Follow along", 2, { fontSize: 30, fontWeight: 800, color: c.text, textAlign: "center" }),
      p("New work, offers and behind the scenes.", { color: c.muted, textAlign: "center" }),
      { type: "social", props: { links: [{ network: "instagram", url: "https://instagram.com/" }, { network: "tiktok", url: "https://tiktok.com/" }, { network: "facebook", url: "https://facebook.com/" }, { network: "youtube", url: "https://youtube.com/" }], look: "brand", shape: "circle" }, style: {}, children: [] },
    ], { backgroundColor: c.surface, paddingY: 64, paddingX: 24 }, { gap: 14, align: "center" }) },
  { id: "contact", name: "Contact details", category: "Contact",
    build: (c) => contact(c, { title: "Visit us", text: "We'd love to see you.", lines: ["123 Main Street, Your City", "(555) 123-4567", "hello@yourbusiness.com", "Open Tuesday to Saturday, 9am to 6pm"],
      button: ["Get directions", "#/"] }) },

  // Footer
  { id: "footer", name: "Footer", category: "Footer",
    build: (c, brand) => {
      const f = footer(c, { text: `© ${new Date().getFullYear()} ${brand}. All rights reserved.`, links: [["Privacy", "#/"], ["Contact", "#/"]], bg: c.surface });
      return { ...f, props: { ...f.props, everyPage: "bottom" } }; // a shared footer: on every page once it's on Home
    } },
];

export const sectionCategories: SectionCategory[] = ["Header", "Pop-ups", "Intro", "About", "Services", "Gallery", "Social proof", "Pricing", "Contact", "Footer"];
