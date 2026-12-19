// KIKI Studio's industry templates: 19 designs for every KIKI industry (and at least 30 with its kinds of business), filled with that industry's wording
// and colors and the business's own name, and built around KIKI live blocks (real services, classes, events,
// products, rooms...). The gallery opens on the business's industry. Photos are placeholders to replace.

import { FONTS, FONT_OPTIONS, contrast, readableDoc, type DesignDocument } from "@kiki-studio/schema";
import { blocks, buildDocument, col, type Child, type PageSpec, type Spec, type Template } from "@kiki-studio/templates";
import type { BlockKind } from "@/lib/kiki-blocks";
import { NICHES, type Niche, type StyleId } from "@/lib/studio-niches";

type Palette = Parameters<typeof blocks.hero>[0];
type Link = [label: string, href: string];

interface Industry {
  label: string; // the gallery category
  accents: [string, string, string];
  eyebrow: string;
  headline: string;
  intro: string;
  highlights: [icon: string, title: string, text: string][];
  aboutTitle: string;
  about: string;
  stats: [string, string][];
  quotes: string[];
  main: BlockKind; // the live block the page is built around
  mainTitle: string;
  second?: BlockKind; // another live block some designs add
  secondTitle?: string;
  cta: Link; // the main thing to do ("#/book" becomes the store's booking page)
  menu?: [string, string, string][]; // restaurants: a sample menu (dish, description, price)
}

const I: Record<string, Industry> = {
  retail: {
    label: "Clothing & retail", accents: ["#111827", "#be185d", "#0f766e"], eyebrow: "New season",
    headline: "Pieces you'll wear on repeat", intro: "Thoughtfully chosen clothing and accessories, in store and online.",
    highlights: [["✦", "Hand-picked", "Every piece chosen for quality and fit."], ["⇄", "Easy returns", "Changed your mind? Return within 30 days."], ["✈", "Fast shipping", "Orders ship in one to two days."]],
    aboutTitle: "Our story", about: "We started with a simple idea: clothes that feel good, last for years and don't cost the earth.",
    stats: [["2,000+", "Happy customers"], ["30-day", "Returns"], ["4.9★", "Average rating"]],
    quotes: ["My new favorite shop. Everything fits beautifully.", "Great quality and the fastest delivery.", "Friendly staff and lovely pieces every time."],
    main: "products", mainTitle: "New arrivals", second: "gift", cta: ["Shop now", "#/products"],
  },
  beauty: {
    label: "Salons & beauty", accents: ["#be185d", "#9333ea", "#b45309"], eyebrow: "Hair · Nails · Makeup",
    headline: "Look good. Feel even better.", intro: "Expert stylists, a relaxing space and appointments that fit your day.",
    highlights: [["✂", "Expert stylists", "Trained in the latest cuts, colors and treatments."], ["♥", "Products we love", "Professional, kind-to-hair products."], ["⏱", "Book in a minute", "Pick a time online, any time."]],
    aboutTitle: "Welcome to the chair", about: "Our team loves what they do. Sit back, relax and leave looking (and feeling) your best.",
    stats: [["10+", "Years of experience"], ["5,000", "Happy clients"], ["4.9★", "Average rating"]],
    quotes: ["Best haircut I've ever had. I'm hooked!", "So relaxing, and my color has never looked better.", "Friendly, professional and always on time."],
    main: "services", mainTitle: "Our services", second: "gift", cta: ["Book now", "#/book"],
  },
  fitness: {
    label: "Gyms & studios", accents: ["#dc2626", "#2563eb", "#16a34a"], eyebrow: "Classes for every level",
    headline: "Stronger every week", intro: "Friendly coaches, classes for every level and a community that keeps you going.",
    highlights: [["◎", "Every level welcome", "Beginners and athletes train side by side."], ["⚡", "Expert coaches", "Certified coaches who know your name."], ["📅", "Book your spot", "Reserve classes online in seconds."]],
    aboutTitle: "More than a gym", about: "We built a place where everyone feels welcome. Come for the workout, stay for the people.",
    stats: [["30+", "Classes a week"], ["800", "Members"], ["4.9★", "Member rating"]],
    quotes: ["The coaches make every class fun.", "I've never stuck with a gym this long!", "Such a welcoming community."],
    main: "schedule", mainTitle: "This week's classes", second: "plans", secondTitle: "Memberships", cta: ["Book a class", "#/schedule"],
  },
  restaurant: {
    label: "Restaurants & cafés", accents: ["#b91c1c", "#15803d", "#b45309"], eyebrow: "Fresh · Local · Made daily",
    headline: "Good food, made with care", intro: "Seasonal dishes, warm service and a table waiting for you.",
    highlights: [["♨", "Made fresh", "Cooked to order with local ingredients."], ["🍷", "Something to share", "Plates made for good company."], ["🛍", "Order online", "Pick up or delivery in a few taps."]],
    aboutTitle: "From our kitchen", about: "Our menu follows the seasons and the best our local farmers grow. Everything is made here, every day.",
    stats: [["Since 2015", "Serving the neighborhood"], ["100%", "Made in house"], ["4.8★", "Guest rating"]],
    quotes: ["Every dish is a delight.", "Our favorite spot for date night.", "Warm, friendly and delicious."],
    main: "actions", mainTitle: "", second: "events", secondTitle: "Coming up", cta: ["Reserve a table", "#/reserve"],
    menu: [["House salad", "Seasonal greens, citrus dressing", "$12"], ["Wood-fired chicken", "Herbs, lemon, roasted vegetables", "$24"], ["Chocolate tart", "Sea salt, cream", "$9"]],
  },
  nightlife: {
    label: "Clubs, bars & venues", accents: ["#a855f7", "#ec4899", "#06b6d4"], eyebrow: "Live · Loud · Late",
    headline: "Your best nights start here", intro: "Great music, great drinks and the best crowd in town.",
    highlights: [["♫", "Top DJs & bands", "A packed lineup every weekend."], ["🍸", "Craft cocktails", "Made by bartenders who care."], ["★", "VIP tables", "Bottle service and the best view."]],
    aboutTitle: "The place to be", about: "From relaxed early drinks to dancing until close, every night is a little different here.",
    stats: [["100+", "Nights a year"], ["5", "Bars"], ["4.8★", "Guest rating"]],
    quotes: ["Best night out in the city!", "Amazing sound and an even better crowd.", "VIP was worth every penny."],
    main: "events", mainTitle: "Upcoming nights", second: "plans", secondTitle: "VIP membership", cta: ["Get tickets", "#/events"],
  },
  wellness: {
    label: "Spas & wellness", accents: ["#0f766e", "#7c3aed", "#a16207"], eyebrow: "Massage · Facials · Calm",
    headline: "Slow down. Breathe. Feel better.", intro: "Massage, facials and quiet time, in a space made for rest.",
    highlights: [["☾", "Deep relaxation", "Leave the noise of the day behind."], ["✿", "Skilled therapists", "Licensed, caring and experienced."], ["♡", "Treat someone", "Gift cards for every occasion."]],
    aboutTitle: "A place to rest", about: "Every treatment is tailored to you, from the pressure of a massage to the scent in the room.",
    stats: [["15+", "Treatments"], ["3,000", "Guests a year"], ["5.0★", "Guest rating"]],
    quotes: ["The most relaxing hour of my month.", "Truly a sanctuary.", "My therapist knew exactly what I needed."],
    main: "services", mainTitle: "Treatments", second: "plans", secondTitle: "Memberships & packages", cta: ["Book a treatment", "#/book"],
  },
  pets: {
    label: "Pet grooming & care", accents: ["#ea580c", "#0284c7", "#16a34a"], eyebrow: "Grooming · Daycare · Boarding",
    headline: "Happy pets, happy owners", intro: "Gentle grooming, playful daycare and cozy boarding while you're away.",
    highlights: [["🐾", "Gentle care", "Patient groomers who love every breed."], ["☀", "Daycare & play", "Supervised play in small groups."], ["⌂", "Cozy boarding", "Private suites and lots of cuddles."]],
    aboutTitle: "We love your pets", about: "Every pet is treated like family. Clean, calm and safe, with plenty of treats.",
    stats: [["4,000+", "Pets pampered"], ["7 days", "A week"], ["4.9★", "Owner rating"]],
    quotes: ["My dog can't wait to come back!", "Gentle, patient and so clean.", "Boarding gave me total peace of mind."],
    main: "services", mainTitle: "Grooming & care", second: "rentals", secondTitle: "Boarding", cta: ["Book now", "#/book"],
  },
  home_services: {
    label: "Home services & trades", accents: ["#1d4ed8", "#ca8a04", "#15803d"], eyebrow: "Licensed · Insured · On time",
    headline: "Reliable work, fair prices", intro: "We come to you. Book a visit or ask for a free estimate.",
    highlights: [["✓", "Licensed & insured", "Peace of mind on every job."], ["⏱", "On time", "We show up when we say we will."], ["$", "Upfront prices", "No surprises on the bill."]],
    aboutTitle: "Local and trusted", about: "We're a local team that takes pride in doing the job right the first time.",
    stats: [["2,500+", "Jobs done"], ["15", "Years local"], ["4.9★", "Customer rating"]],
    quotes: ["On time, tidy and great value.", "They fixed what two others couldn't.", "Friendly team and honest prices."],
    main: "services", mainTitle: "What we do", second: "reviews", cta: ["Book a visit", "#/book"],
  },
  education: {
    label: "Lessons & tutoring", accents: ["#2563eb", "#7c3aed", "#059669"], eyebrow: "Learn something new",
    headline: "Patient teachers, real progress", intro: "Private lessons, small classes and courses for every age and level.",
    highlights: [["✎", "Expert teachers", "Experienced and genuinely patient."], ["◎", "Your pace", "Lessons shaped around each student."], ["📈", "See progress", "Notes after every lesson."]],
    aboutTitle: "Why families choose us", about: "We believe everyone can learn anything with the right teacher and a little encouragement.",
    stats: [["500+", "Students"], ["12", "Teachers"], ["4.9★", "Family rating"]],
    quotes: ["My son finally loves math!", "Patient, kind and so effective.", "The progress notes are fantastic."],
    main: "schedule", mainTitle: "Upcoming classes", second: "services", secondTitle: "Private lessons", cta: ["Book a lesson", "#/book"],
  },
  auto: {
    label: "Auto repair & detailing", accents: ["#dc2626", "#1e40af", "#111827"], eyebrow: "Repair · Service · Detailing",
    headline: "Honest service for your car", intro: "Fast, fair and done right. Book online and track your car's progress.",
    highlights: [["🔧", "Certified techs", "Every make and model."], ["📍", "Track your car", "Live updates from check-in to pickup."], ["$", "Fair prices", "We call before any extra work."]],
    aboutTitle: "Straight talk, quality work", about: "No upselling, no jargon. We explain what your car needs and why.",
    stats: [["10,000+", "Cars serviced"], ["20", "Years in business"], ["4.9★", "Driver rating"]],
    quotes: ["Honest and quick. My go-to shop.", "Loved getting updates on my car.", "My car looks brand new after the detail."],
    main: "services", mainTitle: "Services", second: "plans", secondTitle: "Wash club", cta: ["Book service", "#/book"],
  },
  stays: {
    label: "Hotels & vacation rentals", accents: ["#0e7490", "#a16207", "#166534"], eyebrow: "Stay a while",
    headline: "Your home away from home", intro: "Comfortable rooms, thoughtful touches and the best rates when you book direct.",
    highlights: [["☀", "Wake up rested", "Comfy beds and quiet rooms."], ["☕", "Little extras", "Fresh coffee and local tips."], ["$", "Best rate direct", "Always the lowest price here."]],
    aboutTitle: "Welcome", about: "We're a small, independent place where every guest is welcomed like a friend.",
    stats: [["1,200+", "Happy guests"], ["Walk", "To everything"], ["4.9★", "Guest rating"]],
    quotes: ["Spotless, cozy and the best breakfast.", "Felt like home from the moment we arrived.", "We're already planning our next stay."],
    main: "rentals", mainTitle: "Our rooms", second: "gift", cta: ["Check availability", "#/rentals"],
  },
  creative: {
    label: "Photographers & creatives", accents: ["#111827", "#b45309", "#be123c"], eyebrow: "Portraits · Weddings · Brands",
    headline: "Photos you'll treasure", intro: "Relaxed sessions and timeless images of the people and moments you love.",
    highlights: [["◐", "Natural style", "Real moments, beautifully lit."], ["✦", "Private galleries", "Pick your favorites online."], ["⏱", "Quick delivery", "Edited photos within two weeks."]],
    aboutTitle: "Behind the camera", about: "I love making people feel at ease, because that's when the best photos happen.",
    stats: [["300+", "Sessions"], ["80", "Weddings"], ["5.0★", "Client rating"]],
    quotes: ["We cried happy tears seeing the gallery.", "So easy to work with. Gorgeous photos.", "Captured our family perfectly."],
    main: "services", mainTitle: "Sessions", second: "gift", cta: ["Book a session", "#/book"],
  },
  tattoo: {
    label: "Tattoo & piercing", accents: ["#111111", "#b91c1c", "#0f766e"], eyebrow: "Custom work · Walk-ins welcome",
    headline: "Custom work by experienced artists", intro: "Bring your idea. We'll design something you'll love for life.",
    highlights: [["✎", "Custom designs", "Drawn just for you."], ["✓", "Clean & safe", "Single-use needles and a spotless studio."], ["♥", "Free consultations", "Talk it through with an artist first."]],
    aboutTitle: "Meet the studio", about: "Our artists work in many styles, from fine line to bold traditional. Every piece is one of a kind.",
    stats: [["15+", "Years tattooing"], ["5", "Artists"], ["4.9★", "Client rating"]],
    quotes: ["Exactly what I imagined, only better.", "Super clean studio and a lovely artist.", "Healed perfectly. Booking my next one!"],
    main: "services", mainTitle: "Book with us", second: "gift", cta: ["Request a design", "#/design-request"],
  },
  kids: {
    label: "Kids activities & parties", accents: ["#f59e0b", "#ec4899", "#3b82f6"], eyebrow: "Play · Learn · Celebrate",
    headline: "Where kids have the best day", intro: "Open play, after-school clubs and birthday parties they'll talk about for weeks.",
    highlights: [["🎈", "Amazing parties", "We handle everything, you enjoy it."], ["☀", "Open play", "Drop in and burn off energy."], ["♥", "Caring staff", "Trained, checked and fun."]],
    aboutTitle: "Fun, safe and friendly", about: "Our space is designed for little explorers, with friendly staff watching every moment.",
    stats: [["1,000+", "Parties hosted"], ["7 days", "Open"], ["4.9★", "Parent rating"]],
    quotes: ["Best birthday party ever!", "My kids beg to come back every weekend.", "Staff were wonderful with the little ones."],
    main: "schedule", mainTitle: "What's on", second: "events", secondTitle: "Camps & events", cta: ["Book a party", "#/book"],
  },
  real_estate: {
    label: "Real estate", accents: ["#1e3a8a", "#0f766e", "#7c2d12"], eyebrow: "Buy · Sell · Rent",
    headline: "Find your next home", intro: "Local experts who know every street. Let's find the right place for you.",
    highlights: [["⌂", "Local knowledge", "We know the neighborhoods inside out."], ["✓", "Honest advice", "Clear guidance at every step."], ["📈", "Top results", "Homes sold faster, for more."]],
    aboutTitle: "Your local experts", about: "Buying or selling a home is a big step. We're with you from the first viewing to the keys.",
    stats: [["500+", "Homes sold"], ["21", "Days on market"], ["4.9★", "Client rating"]],
    quotes: ["They found our dream home in a week.", "Sold above asking. Couldn't be happier.", "Patient, honest and knowledgeable."],
    main: "listings", mainTitle: "Featured homes", second: "reviews", cta: ["Browse homes", "#/listings"],
  },
  travel: {
    label: "Tours & travel", accents: ["#0369a1", "#15803d", "#c2410c"], eyebrow: "Small groups · Local guides",
    headline: "Unforgettable trips with local guides", intro: "See the real side of the place, with people who call it home.",
    highlights: [["🧭", "Local guides", "Stories you won't find in a guidebook."], ["👥", "Small groups", "More time with your guide."], ["✓", "Free cancellation", "Plans change. We get it."]],
    aboutTitle: "Why travel with us", about: "We started guiding friends around our hometown. Today we share it with travelers from everywhere.",
    stats: [["20,000+", "Happy travelers"], ["40", "Tours"], ["4.9★", "Traveler rating"]],
    quotes: ["The highlight of our whole trip!", "Our guide was funny and so knowledgeable.", "Perfectly organized from start to finish."],
    main: "tours", mainTitle: "Tours & trips", second: "gift", cta: ["Find a tour", "#/tours"],
  },
  services: {
    label: "Services & appointments", accents: ["#4f46e5", "#0f766e", "#b45309"], eyebrow: "Book online in a minute",
    headline: "Expert help, when you need it", intro: "Friendly, professional service. Pick a time that suits you.",
    highlights: [["✓", "Experienced", "Years of doing this well."], ["⏱", "Easy booking", "Online, any time of day."], ["♥", "Friendly", "We're glad you're here."]],
    aboutTitle: "About us", about: "We're a small team that cares about doing great work and treating people well.",
    stats: [["1,000+", "Clients"], ["10", "Years"], ["4.9★", "Client rating"]],
    quotes: ["Professional and so easy to book.", "Excellent from start to finish.", "Highly recommend!"],
    main: "services", mainTitle: "Services", second: "gift", cta: ["Book now", "#/book"],
  },
};

// ---------- The 19 designs ----------

const lum = (hex: string) => {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};
const on = (bg: string) => (lum(bg) > 0.6 ? "#111111" : "#ffffff");
const rgbOf = (hex: string): [number, number, number] => [0, 2, 4].map((i) => parseInt(hex.replace("#", "").slice(i, i + 2), 16) || 0) as [number, number, number];
const toHex = (c: [number, number, number]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

/** Secondary text readable on both the page and its tinted sections (WCAG AA, 4.5:1): darken (or lighten) until it is. */
function readable(muted: string, backgrounds: string[]): string {
  let c = rgbOf(muted);
  const dark = lum(backgrounds[0]!) < 0.4;
  for (let i = 0; i < 40 && backgrounds.some((b) => contrast(c, rgbOf(b)) < 4.6); i++) {
    c = c.map((v) => (dark ? v + (255 - v) * 0.08 : v * 0.92)) as [number, number, number];
  }
  return toHex(c);
}

interface Look { bg: string; surface: string; text: string; muted: string; font: string; radius: number; primary?: string; heading?: string }

/** A web font's stack by its name (see FONT_OPTIONS in KIKI Studio). */
const web = (name: string) => FONT_OPTIONS.find((f) => f.label === name)!.value;
const LOOKS: Record<string, Look> = {
  classic: { bg: "#ffffff", surface: "#f6f7f9", text: "#111827", muted: "#6b7280", font: FONTS.system, radius: 10, heading: web("Poppins") },
  bold: { bg: "#0b0b0f", surface: "#17171d", text: "#f5f5f7", muted: "#a1a1aa", font: FONTS.futura, radius: 0, heading: web("Oswald") },
  warm: { bg: "#fbf6ef", surface: "#f3e9dc", text: "#3b2a1e", muted: "#7a6656", font: FONTS.palatino, radius: 14, heading: web("Lora") },
  minimal: { bg: "#ffffff", surface: "#fafafa", text: "#0a0a0a", muted: "#737373", font: FONTS.helvetica, radius: 0, heading: web("Inter") },
  luxe: { bg: "#0f0d0b", surface: "#1b1815", text: "#f4ede4", muted: "#b8ab9a", font: FONTS.didot, radius: 2, primary: "#c9a45c", heading: web("Cormorant Garamond") },
  fresh: { bg: "#f4fbf8", surface: "#e6f5ee", text: "#12332a", muted: "#4b6b61", font: FONTS.avenir, radius: 18, heading: web("Nunito") },
  vibrant: { bg: "#ffffff", surface: "#fff4e8", text: "#1a1a2e", muted: "#5c5c74", font: FONTS.avenir, radius: 22, heading: web("Outfit") },
  modern: { bg: "#f8fafc", surface: "#eef2f7", text: "#0f172a", muted: "#64748b", font: FONTS.system, radius: 12, heading: web("Manrope") },
  cozy: { bg: "#fffaf3", surface: "#f6ecdf", text: "#2d2416", muted: "#7d6e5b", font: FONTS.serif, radius: 16, heading: web("Fraunces") },
  editorial: { bg: "#ffffff", surface: "#f2f2f0", text: "#111111", muted: "#6b6b6b", font: FONTS.serif, radius: 0, heading: web("Playfair Display") },
  sunny: { bg: "#fffdf6", surface: "#fff3cf", text: "#2a2210", muted: "#6b5d3a", font: web("DM Sans"), radius: 20, heading: web("Rubik") },
  midnight: { bg: "#0b1120", surface: "#131c31", text: "#e5eaf3", muted: "#9aa7bd", font: web("Inter"), radius: 14, heading: web("Manrope") },
  botanical: { bg: "#f4f6f0", surface: "#e4eadc", text: "#1e2b1c", muted: "#5d6b58", font: web("Lato"), radius: 16, heading: web("DM Serif Display") },
  blush: { bg: "#fff8f8", surface: "#fbe9ec", text: "#3a1f27", muted: "#7d5c66", font: web("Raleway"), radius: 24, heading: web("Cormorant Garamond") },
  gallery: { bg: "#f6f5f3", surface: "#ebe9e5", text: "#1c1917", muted: "#6f6a64", font: web("Work Sans"), radius: 4, heading: web("Archivo Black") },
  coastal: { bg: "#f5f9fb", surface: "#e2eef4", text: "#0c2a3a", muted: "#4f6b7a", font: web("Nunito"), radius: 14, heading: web("Montserrat") },
  retro: { bg: "#fdf1dc", surface: "#f7dcb0", text: "#3a1d0c", muted: "#7a5232", font: web("Rubik"), radius: 18, heading: web("Righteous") },
  pro: { bg: "#ffffff", surface: "#f1f4f9", text: "#162033", muted: "#5b677d", font: web("Open Sans"), radius: 8, heading: web("Montserrat") },
  neon: { bg: "#07070a", surface: "#121218", text: "#f4f4f7", muted: "#a3a3b2", font: web("Outfit"), radius: 12, heading: web("Bebas Neue") },
};

/** Each design's menu style. */
const MENUS: Record<string, Parameters<typeof blocks.nav>[4]> = {
  classic: { variant: "classic" }, bold: { variant: "bold" }, warm: { variant: "classic" }, minimal: { variant: "underline" },
  luxe: { variant: "centered" }, fresh: { variant: "pill" }, vibrant: { variant: "pill" }, modern: { variant: "classic", sticky: true },
  cozy: { variant: "centered" }, editorial: { variant: "underline" },
  sunny: { variant: "pill" }, midnight: { variant: "classic", sticky: true }, botanical: { variant: "centered" }, blush: { variant: "centered" },
  gallery: { variant: "underline" }, coastal: { variant: "classic" }, retro: { variant: "pill" }, pro: { variant: "classic", sticky: true }, neon: { variant: "bold" },
};

const STYLES: { id: keyof typeof LOOKS; name: string; description: string; accent: 0 | 1 | 2 }[] = [
  { id: "classic", name: "Classic", description: "Light and clean, with what you offer front and center.", accent: 0 },
  { id: "bold", name: "Bold", description: "Dark and striking, with a big photo and strong type.", accent: 1 },
  { id: "warm", name: "Warm", description: "Soft earthy colors and a big welcoming photo.", accent: 2 },
  { id: "minimal", name: "Minimal", description: "Lots of white space. Simple and calm.", accent: 0 },
  { id: "luxe", name: "Luxe", description: "Black and gold, elegant serif type. Feels premium.", accent: 0 },
  { id: "fresh", name: "Fresh", description: "Light, airy and friendly, with rounded shapes.", accent: 2 },
  { id: "vibrant", name: "Vibrant", description: "Full of color and energy. Great with photos.", accent: 1 },
  { id: "modern", name: "Modern", description: "Crisp and professional, with About and Contact pages.", accent: 1 },
  { id: "cozy", name: "Cozy", description: "Cream tones and storytelling, like a neighborhood favorite.", accent: 2 },
  { id: "editorial", name: "Editorial", description: "Magazine-style: big type and a photo gallery.", accent: 0 },
  { id: "sunny", name: "Sunny", description: "Bright and cheerful, with a scrolling banner and how it works in 3 steps.", accent: 2 },
  { id: "midnight", name: "Midnight", description: "Deep navy and calm, with numbers that count up and one big review.", accent: 1 },
  { id: "botanical", name: "Botanical", description: "Sage greens and a story told as a timeline, with opening hours.", accent: 2 },
  { id: "blush", name: "Blush", description: "Soft pinks and elegant type, with a photo wall and a checklist.", accent: 0 },
  { id: "gallery", name: "Gallery", description: "Photos first: a big masonry wall that enlarges on tap.", accent: 0 },
  { id: "coastal", name: "Coastal", description: "Sea blues and sand, with opening hours and common questions.", accent: 1 },
  { id: "retro", name: "Retro", description: "Warm 70s colors, rounded type and a scrolling banner.", accent: 1 },
  { id: "pro", name: "Professional", description: "Trustworthy and clear: logos, steps, numbers and About and Contact pages.", accent: 1 },
  { id: "neon", name: "Neon", description: "Black with a bright accent, big condensed type and a photo wall.", accent: 0 },
];

const photo = (seed: string, w = 1200, h = 800) => `https://picsum.photos/seed/${seed}/${w}/${h}`;

/** A KIKI live block (Studio plugin node). On dark designs it sits in a rounded white card. */
function live(kind: BlockKind, c: Palette, title = "", dark = false, more: Record<string, string | number | boolean> = {}): Spec {
  const block: Spec = { type: "plugin", props: { kind, settings: { title, link: true, ...more } }, style: dark ? { borderRadius: 16, maxWidth: 1200 } : {}, children: [] };
  return dark ? col([block], { backgroundColor: c.bg, paddingY: 24, paddingX: 24 }, { gap: 0 }) : block;
}

/** "How it works" in three steps, from the industry's main thing to do. */
const howItWorks = (ind: Industry): [string, string][] => [
  [ind.cta[0], "Online in under a minute, any time of day."],
  [ind.highlights[0]![1], ind.highlights[0]![2]],
  ["Come back any time", "We'll remember what you like for next time."],
];
/** A short story as a timeline. */
const storyOf = (ind: Industry): [string, string, string][] => [
  ["Where it started", ind.about, "The beginning"],
  ["Growing with our neighbors", "More people, more ideas, and the same care in everything we do.", "Along the way"],
  ["Still just getting started", ind.intro, "Today"],
];
/** Reasons to choose them, as a checklist. */
const whyUs = (ind: Industry): string[] => [...ind.highlights.map(([, title, text]) => `${title}: ${text.replace(/\.$/, "")}`), ...ind.stats.map(([v, l]) => `${v} ${l.toLowerCase()}`)];
const reviewsOf = (ind: Industry): [string, string, string][] => ind.quotes.map((q, i) => [q, ["Jamie R.", "Sam T.", "Alex M."][i]!, ["Customer since 2022", "Regular", "First visit"][i]!]);
const faqsOf = (ind: Industry): [string, string][] => [
  [`How do I ${ind.cta[0].toLowerCase()}?`, `Tap “${ind.cta[0]}” at the top of the page. It only takes a minute.`],
  ["Can I change or cancel?", "Of course. Just let us know as early as you can and we'll sort it out."],
  ["Where are you, and when are you open?", "Our address and opening hours are at the bottom of this page."],
  ["Do you offer gift cards?", "Yes! They make a lovely present, and they're sent by email in seconds."],
];

function design(key: string, ind: Industry, style: (typeof STYLES)[number], name: string): DesignDocument {
  const look = LOOKS[style.id];
  const primary = look.primary ?? ind.accents[style.accent];
  const c: Palette = { ...look, muted: readable(look.muted, [look.bg, look.surface]), primary, onPrimary: on(primary) };
  const dark = lum(c.bg) < 0.4;
  const B = blocks;
  const p = (n: number) => photo(`kiki-${key}-${n}`);
  const navLinks: Link[] = [["About", "#/about"], ["Contact", "#/contact"]];
  const cta = B.primaryBtn(c, ind.cta[0], ind.cta[1]);
  const second = ind.second ? live(ind.second, c, ind.secondTitle ?? "", dark) : null;
  const main = live(ind.main, c, ind.mainTitle, dark);
  const reviews = live("reviews", c, "", dark);
  const menu = ind.menu ? B.list(c, { title: "From the menu", groups: [{ rows: ind.menu.map(([title, text, right]) => ({ title, text, right })) }] }) : null;
  const features = B.features(c, { title: `Why people choose ${name}`, items: ind.highlights.map(([icon, title, text]) => ({ icon, title, text })) });
  const quotes = B.testimonials(c, { title: "What people say", items: ind.quotes.map((quote, i) => ({ quote, name: ["A happy customer", "A regular", "A first-timer"][i]! })), bg: c.surface });
  const footerLinks: Link[] = style.id === "classic" || style.id === "modern" ? [["About", "#/about"], ["Contact", "#/contact"]]
    : style.id === "luxe" ? [["Contact", "#/contact"]] : [[ind.cta[0], ind.cta[1]]];
  const footer = B.footer(c, { text: `© ${new Date().getFullYear()} ${name}`, links: footerLinks, bg: c.surface });
  // The business's real address, phone, email and hours, from its KIKI profile
  const contact = live("contact", c, "Visit us", dark, { hours: true });
  // A Join our list form; sign-ups land on the business's newsletter list
  const news = live("newsletter", c, "", dark, { text: "", button: "Sign up", askName: false });
  const contactIntro = B.textBlock(c, { eyebrow: "Contact", title: `Get in touch with ${name}`, paragraphs: ["We'd love to hear from you. Here's where to find us and how to reach us."] });
  const story = (reverse = false, bg?: string) => B.split(c, { eyebrow: ind.aboutTitle, title: `About ${name}`, text: ind.about, image: p(2), reverse, bg });
  const nav = (links: Link[] = [["Home", "#/"]]) => B.nav(c, name, links, ind.cta, MENUS[style.id]);
  // Photos in different shapes, for masonry walls
  const tall = (n: number) => photo(`kiki-${key}-${n}`, 1000, [800, 1250, 1000, 1150, 760, 1300][n % 6]);

  let pages: PageSpec[];
  const home = (body: Child[]): PageSpec => ({ name: "Home", path: "/", body });
  switch (style.id) {
    case "classic":
      pages = [
        home([nav(navLinks), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta, B.ghostBtn(c, "About us", "#/about")] }),
          main, menu, features, reviews, B.cta(c, { title: "Ready when you are", text: ind.intro, button: ind.cta, bg: c.primary, color: c.onPrimary }), contact, footer]),
        { name: "About", path: "/about", body: [nav(navLinks), B.textBlock(c, { eyebrow: ind.aboutTitle, title: `About ${name}`, paragraphs: [ind.about] }), B.stats(c, { items: ind.stats, bg: c.surface }), story(true), footer] },
        { name: "Contact", path: "/contact", body: [nav(navLinks), contactIntro, contact, footer] },
      ];
      break;
    case "bold":
      pages = [home([nav(), B.hero(c, { layout: "split", eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta], image: p(1) }),
        B.stats(c, { items: ind.stats, bg: c.surface }), main, menu, story(), reviews,
        B.cta(c, { title: ind.headline, button: ind.cta, bg: c.primary, color: c.onPrimary }), footer])];
      break;
    case "warm":
      pages = [home([nav(), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta], image: p(1) }),
        story(false, c.surface), main, menu, B.gallery(c, { title: "Take a look", images: [3, 4, 5, 6, 7, 8].map(p) }), reviews, contact, footer])];
      break;
    case "minimal":
      pages = [home([nav(), B.hero(c, { title: ind.headline, text: ind.intro, actions: [cta] }), live("actions", c, "", dark), main, menu, features, footer])];
      break;
    case "luxe":
      pages = [
        home([nav([["Home", "#/"], ["Contact", "#/contact"]]), B.hero(c, { layout: "split", eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta], image: p(1) }),
          B.logos(c, { label: "As featured in", names: ["Local News", "City Magazine", "Best of the Year"] }), story(true, c.surface), main, menu, quotes,
          B.cta(c, { title: "Reserve your visit", button: ind.cta, bg: c.surface }), footer]),
        { name: "Contact", path: "/contact", body: [nav([["Home", "#/"], ["Contact", "#/contact"]]), contactIntro, contact, footer] },
      ];
      break;
    case "fresh":
      pages = [home([nav(), B.hero(c, { layout: "split", eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta, B.ghostBtn(c, "Learn more", "#/")], image: p(1) }),
        features, main, menu, second, B.cta(c, { title: "Come say hello", text: ind.intro, button: ind.cta, bg: c.primary, color: c.onPrimary }), contact, news, footer])];
      break;
    case "vibrant":
      pages = [home([nav(), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [B.primaryBtn(c, ind.cta[0], ind.cta[1], { backgroundColor: c.onPrimary, color: c.primary })], bg: c.primary, titleColor: c.onPrimary, textColor: c.onPrimary }),
        B.cards(c, { title: `Why ${name}`, items: ind.highlights.map(([, title, text], i) => ({ image: p(10 + i), title, text })) }), main, menu,
        B.gallery(c, { title: "Gallery", images: [3, 4, 5, 6].map(p), bg: c.surface }), reviews, footer])];
      break;
    case "modern":
      pages = [
        home([nav(navLinks), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta], image: p(1) }), live("actions", c, "", dark), main, menu,
          B.stats(c, { items: ind.stats, bg: c.surface }), second, reviews, footer]),
        { name: "About", path: "/about", body: [nav(navLinks), story(), features, quotes, footer] },
        { name: "Contact", path: "/contact", body: [nav(navLinks), contactIntro, contact, footer] },
      ];
      break;
    case "cozy":
      pages = [home([nav(), B.hero(c, { layout: "split", title: ind.headline, text: ind.intro, actions: [cta], image: p(1) }),
        B.textBlock(c, { eyebrow: ind.aboutTitle, title: `Welcome to ${name}`, paragraphs: [ind.about], bg: c.surface }), main, menu,
        B.gallery(c, { images: [3, 4, 5].map(p) }), quotes, contact, footer])];
      break;
    case "sunny":
      pages = [home([nav(), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta] }),
        B.ticker(c, { items: [ind.cta[0], ...ind.highlights.map(([, title]) => title)] }),
        B.steps(c, { title: "How it works", items: howItWorks(ind) }), main, menu,
        B.checklist(c, { title: `Why ${name}`, items: whyUs(ind), bg: c.surface }), B.reviewCards(c, { title: "What people say", items: reviewsOf(ind) }), contact, footer])];
      break;
    case "midnight":
      pages = [
        home([nav([["Home", "#/"], ["Contact", "#/contact"]]), B.hero(c, { layout: "split", eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta], image: p(1) }),
          B.stats(c, { items: ind.stats, bg: c.surface }), main, menu, second, B.bigQuote(c, { quote: ind.quotes[0]!, name: "A happy customer", bg: c.surface }),
          B.cta(c, { title: ind.headline, button: ind.cta, bg: c.primary, color: c.onPrimary }), footer]),
        { name: "Contact", path: "/contact", body: [nav([["Home", "#/"], ["Contact", "#/contact"]]), contactIntro, contact, footer] },
      ];
      break;
    case "botanical":
      pages = [home([nav(), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta], image: p(1) }),
        B.textBlock(c, { eyebrow: ind.aboutTitle, title: `Welcome to ${name}`, paragraphs: [ind.about], bg: c.surface }), main, menu,
        B.steps(c, { title: "Our story", timeline: true, items: storyOf(ind) }), B.photoWall(c, { title: "Take a look", images: [3, 4, 5, 6, 7, 8].map(tall) , bg: c.surface }),
        contact, footer])];
      break;
    case "blush":
      pages = [home([nav(), B.hero(c, { layout: "split", eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta], image: p(1) }),
        B.photoWall(c, { title: "Take a look", images: [3, 4, 5, 6, 7, 8].map(tall), bg: c.surface }), main, menu,
        B.checklist(c, { title: `Why ${name}`, items: whyUs(ind) }), B.reviewCards(c, { title: "Kind words", items: reviewsOf(ind), bg: c.surface }),
        B.cta(c, { title: "We'd love to see you", button: ind.cta, bg: c.primary, color: c.onPrimary }), news, footer])];
      break;
    case "gallery":
      pages = [home([nav(), B.hero(c, { title: ind.headline, text: ind.intro, actions: [B.linkBtn(c, `${ind.cta[0]} →`, ind.cta[1], { color: c.primary, fontWeight: 700 })] }),
        B.photoWall(c, { images: [1, 3, 4, 5, 6, 7, 8, 9, 10].map(tall) }), main, menu, story(false, c.surface),
        B.logos(c, { label: "As featured in", names: ["Local News", "City Magazine", "Best of the Year"] }), news, footer])];
      break;
    case "coastal":
      pages = [home([nav(navLinks), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta], image: p(1) }), features, main, menu,
        B.faqs(c, { items: faqsOf(ind) }), contact, footer]),
        { name: "About", path: "/about", body: [nav(navLinks), story(), B.stats(c, { items: ind.stats, bg: c.surface }), quotes, footer] },
        { name: "Contact", path: "/contact", body: [nav(navLinks), contactIntro, contact, footer] },
      ];
      break;
    case "retro":
      pages = [home([nav(), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [B.primaryBtn(c, ind.cta[0], ind.cta[1], { backgroundColor: c.onPrimary, color: c.primary })], bg: c.primary, titleColor: c.onPrimary, textColor: c.onPrimary }),
        B.ticker(c, { items: [ind.eyebrow, ...ind.highlights.map(([, title]) => title)], bg: c.text, color: c.bg }),
        B.cards(c, { title: `Why ${name}`, items: ind.highlights.map(([, title, text], i) => ({ image: p(10 + i), title, text })) }), main, menu,
        B.stats(c, { items: ind.stats, bg: c.surface }), B.reviewCards(c, { title: "What people say", items: reviewsOf(ind) }), news, footer])];
      break;
    case "pro":
      pages = [
        home([nav(navLinks), B.hero(c, { layout: "split", eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [cta, B.ghostBtn(c, "About us", "#/about")], image: p(1) }),
          B.logos(c, { label: "Trusted by our neighbors and featured in", names: ["Local News", "City Magazine", "Best of the Year", "Business Awards"] }),
          B.steps(c, { title: "How it works", items: howItWorks(ind), bg: c.surface }), main, menu, B.stats(c, { items: ind.stats }),
          B.reviewCards(c, { title: "What clients say", items: reviewsOf(ind), bg: c.surface }), B.faqs(c, { items: faqsOf(ind) }),
          B.cta(c, { title: "Ready to get started?", text: ind.intro, button: ind.cta, bg: c.primary, color: c.onPrimary }), footer]),
        { name: "About", path: "/about", body: [nav(navLinks), story(), B.steps(c, { title: "Our story", timeline: true, items: storyOf(ind), bg: c.surface }), features, footer] },
        { name: "Contact", path: "/contact", body: [nav(navLinks), contactIntro, contact, footer] },
      ];
      break;
    case "neon":
      pages = [home([nav(), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline.toUpperCase(), text: ind.intro, actions: [cta] }),
        B.ticker(c, { items: [ind.cta[0], ...ind.highlights.map(([, title]) => title)] }), main, menu, second,
        B.photoWall(c, { title: "The vibe", images: [3, 4, 5, 6, 7, 8].map(tall), bg: c.surface }), B.bigQuote(c, { quote: ind.quotes[0]!, name: "A regular" }), footer])];
      break;
    default: // editorial
      pages = [home([nav(), B.hero(c, { eyebrow: ind.eyebrow, title: ind.headline, text: ind.intro, actions: [B.linkBtn(c, `${ind.cta[0]} →`, ind.cta[1], { color: c.primary, fontWeight: 700 })] }),
        B.gallery(c, { images: [1, 3, 4, 5, 6, 7].map(p), bg: c.surface }), story(), main, menu, quotes, footer])];
  }
  const built = polish(buildDocument({ name, primaryColor: c.primary, fontFamily: c.font, background: c.bg, textColor: c.text, pages }), style.id);
  // Search titles and descriptions, written from the industry's words (owners can change them)
  return { ...built, theme: { ...built.theme, headingFont: look.heading }, pages: built.pages.map((pg) => ({ ...pg, seo: pg.path === "/"
    ? { title: `${name} | ${ind.headline}`.slice(0, 60), description: ind.intro.slice(0, 160) }
    : { title: `${pg.name} | ${name}`.slice(0, 60), description: (pg.path === "/contact" ? `Visit or contact ${name}. ${ind.intro}` : ind.about).slice(0, 160) } })) };
}

/** Gentle motion: sections after the first two slide (or fade) in as visitors scroll, and buttons lift on hover. */
function polish(doc: DesignDocument, look: string): DesignDocument {
  const effect = look === "minimal" || look === "editorial" || look === "luxe" ? "fade" : "slide-up";
  const nodes = { ...doc.nodes };
  for (const page of doc.pages) {
    for (const id of (nodes[page.rootId]?.children ?? []).slice(2)) {
      const n = nodes[id];
      if (n && n.type !== "menu" && n.type !== "plugin") nodes[id] = { ...n, style: { ...n.style, animate: { effect, duration: 700 } } };
    }
  }
  for (const [id, n] of Object.entries(nodes)) {
    if (n.type === "button") nodes[id] = { ...n, props: { ...n.props, hover: "lift" } };
  }
  // Every piece of text readable on its own background (WCAG AA): nudge failing colors, else black or white
  const color = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
  const fix = (id: string, bg: string | null, photo: boolean) => {
    const n = nodes[id];
    if (!n) return;
    const here = color(n.style.backgroundColor) ?? bg;
    const overPhoto = photo || !!n.style.backgroundImage || !!n.style.gradient;
    const fg = color(n.style.color);
    if ((n.type === "heading" || n.type === "text") && fg && here && !overPhoto) {
      const size = n.style.fontSize ?? (n.type === "heading" ? 28 : 16);
      const need = size >= 24 || ((n.style.fontWeight ?? 400) >= 700 && size >= 18.66) ? 3.1 : 4.6;
      if (contrast(rgbOf(fg), rgbOf(here)) < need) {
        let next = readable(fg, [here]);
        if (contrast(rgbOf(next), rgbOf(here)) < need) {
          // black or white, whichever reads better on this background
          next = contrast([0, 0, 0], rgbOf(here)) >= contrast([255, 255, 255], rgbOf(here)) ? "#111111" : "#ffffff";
        }
        nodes[id] = { ...n, style: { ...n.style, color: next } };
      }
    }
    n.children.forEach((ch) => fix(ch, here, overPhoto));
  };
  for (const page of doc.pages) fix(page.rootId, color(nodes[page.rootId]?.style.backgroundColor) ?? "#ffffff", false);

  // Every page gets one main headline (its first heading), for Google and screen readers
  for (const page of doc.pages) {
    const order: string[] = [];
    const walk = (id: string) => { const n = nodes[id]; if (!n) return; if (n.type === "heading") order.push(id); n.children.forEach(walk); };
    walk(page.rootId);
    const first = order[0] ? nodes[order[0]] : undefined;
    if (first?.type === "heading" && !order.some((id) => { const n = nodes[id]; return n?.type === "heading" && n.props.level === 1; })) {
      nodes[first.id] = { ...first, props: { ...first.props, level: 1 } };
    }
  }
  return { ...doc, nodes };
}

/** The gallery category for an industry ("Salons & beauty"), or null for "something else". */
export const templateCategory = (industry: string) => I[industry]?.label ?? null;


// ---------- Hawaii tour resellers (FareHarbor) ----------
// Five designs for agencies whose whole business is reselling local operators' tours booked through FareHarbor:
// every page is built around the live Partner tours block (Book opens FareHarbor's booking window on the page,
// credited to the agency), often one block per island. Tours appear once the agency adds its FareHarbor links.

const ISLANDS: [title: string, area: string][] = [["Oʻahu tours", "Oahu"], ["Maui tours", "Maui"], ["Big Island tours", "Big Island"], ["Kauaʻi tours", "Kauai"]];
const HI_STEPS: [string, string][] = [
  ["Pick your adventure", "Snorkeling, sunset sails, luaus, helicopter flights and more, from trusted local operators."],
  ["Book in seconds", "Choose a date and pay securely through FareHarbor, right here on our site."],
  ["Get ready for aloha", "Your confirmation comes straight from the tour operator, with everything you need to know."],
];
const HI_FAQ: [string, string][] = [
  ["Who runs the tours?", "Each tour is run by a licensed local operator we know and trust. Their name is on every tour."],
  ["How do I book and pay?", "Tap Book on any tour. You choose a date and pay securely through FareHarbor, the booking system Hawaii's tour operators use."],
  ["Can I change or cancel?", "Each operator has its own cancellation policy, shown before you pay. Many allow free cancellation up to 24 hours before."],
  ["Do I pay more booking here?", "No. You pay the tour operator's own price."],
];
const HI_REVIEWS: [string, string, string][] = [
  ["Booked a sunrise snorkel in two minutes. Best morning of our trip!", "Kelsey M.", "Visiting from Seattle"],
  ["They pointed us to the perfect helicopter tour. Unforgettable.", "Daniel R.", "Honeymoon on Kauaʻi"],
  ["So easy to compare tours on every island in one place.", "The Nguyen family", "Island hopping"],
];
const HI_TICKER = ["Snorkel tours", "Sunset sails", "Helicopter flights", "Luau nights", "Volcano hikes", "Whale watching Dec–Apr"];

function hawaii(name: string): Template[] {
  const looks: { id: string; name: string; description: string; c: Palette; heading: string; menu: Parameters<typeof blocks.nav>[4]; motion: string;
    pages: (c: Palette, x: { nav: (l?: Link[]) => Spec; footer: Spec; contact: Spec; contactIntro: Spec; dark: boolean; tours: (title: string, more?: Record<string, string | number>) => Spec; p: (n: number) => string }) => PageSpec[] }[] = [
    {
      id: "island-hopper", name: "Hawaii tours · Island Hopper", motion: "classic",
      description: "For agencies reselling FareHarbor tours: every island has its own section of bookable tours, with How it works and questions answered.",
      c: { bg: "#ffffff", surface: "#eef8fa", text: "#0b2a35", muted: "#4d6973", font: web("Nunito"), radius: 14, primary: "#0e7490", onPrimary: "#ffffff" }, heading: web("Montserrat"), menu: { variant: "classic", sticky: true },
      pages: (c, x) => [
        { name: "Home", path: "/", body: [x.nav([["All tours", "#/our-tours"], ["About", "#/about"], ["Contact", "#/contact"]]),
          blocks.hero(c, { eyebrow: "Oʻahu · Maui · Big Island · Kauaʻi", title: "Every island. Every adventure. One easy booking.", text: "Hand-picked tours from trusted local operators, booked in seconds.", actions: [blocks.primaryBtn(c, "Find a tour", "#/our-tours")], image: x.p(1) }),
          blocks.ticker(c, { items: HI_TICKER }),
          ...ISLANDS.map(([title, area]) => x.tours(title, { area, count: 3 })),
          blocks.steps(c, { title: "How booking works", items: HI_STEPS, bg: c.surface }),
          blocks.reviewCards(c, { title: "Mahalo for the kind words", items: HI_REVIEWS }),
          blocks.faqs(c, { items: HI_FAQ, bg: c.surface }), x.footer] },
        { name: "All tours", path: "/our-tours", body: [x.nav([["All tours", "#/our-tours"], ["About", "#/about"], ["Contact", "#/contact"]]),
          blocks.textBlock(c, { eyebrow: "Across the islands", title: "All tours", paragraphs: ["Every tour we offer, from trusted local operators. Tap Book to choose a date."] }),
          ...ISLANDS.map(([title, area]) => x.tours(title, { area, count: 24 })), x.footer] },
        { name: "About", path: "/about", body: [x.nav([["All tours", "#/our-tours"], ["About", "#/about"], ["Contact", "#/contact"]]),
          blocks.split(c, { eyebrow: "Locally owned", title: `About ${name}`, text: "We live here, we've done these tours, and we only recommend operators we'd book for our own families.", image: x.p(2) }),
          blocks.stats(c, { items: [["100+", "Tours across the islands"], ["4", "Islands"], ["4.9★", "Guest rating"]], bg: c.surface }), x.footer] },
        { name: "Contact", path: "/contact", body: [x.nav([["All tours", "#/our-tours"], ["About", "#/about"], ["Contact", "#/contact"]]), x.contactIntro, x.contact, x.footer] },
      ],
    },
    {
      id: "sunset", name: "Hawaii tours · Sunset", motion: "warm",
      description: "For agencies reselling FareHarbor tours: warm sunset colors, your most-loved tours up front, a photo wall and one big review.",
      c: { bg: "#fff8f3", surface: "#fde9dc", text: "#3a1c10", muted: "#7a5546", font: web("DM Sans"), radius: 18, primary: "#c2410c", onPrimary: "#ffffff" }, heading: web("DM Serif Display"), menu: { variant: "centered" },
      pages: (c, x) => [
        { name: "Home", path: "/", body: [x.nav(),
          blocks.hero(c, { layout: "split", eyebrow: "Tours across Hawaiʻi", title: "Make this trip the one you talk about for years", text: "Sunset sails, luaus and hidden waterfalls with local guides. Book in a minute.", actions: [blocks.primaryBtn(c, "See tours", "#/")], image: x.p(1) }),
          x.tours("Our most-loved tours", { count: 9 }),
          blocks.stats(c, { items: [["10,000+", "Happy travelers"], ["4", "Islands"], ["4.9★", "Average rating"]], bg: c.surface }),
          blocks.photoWall(c, { title: "Moments from the islands", images: [3, 4, 5, 6, 7, 8].map(x.p) }),
          blocks.bigQuote(c, { quote: HI_REVIEWS[0]![0], name: HI_REVIEWS[0]![1], role: HI_REVIEWS[0]![2], bg: c.surface }),
          blocks.faqs(c, { items: HI_FAQ }), x.contact, x.footer] },
      ],
    },
    {
      id: "lava", name: "Hawaii tours · Lava", motion: "bold",
      description: "For agencies reselling FareHarbor tours: dark and bold for adventure: helicopters, volcano hikes and night dives.",
      c: { bg: "#0c0a09", surface: "#1c1917", text: "#fafaf9", muted: "#a8a29e", font: web("Outfit"), radius: 10, primary: "#ea580c", onPrimary: "#ffffff" }, heading: web("Bebas Neue"), menu: { variant: "bold" },
      pages: (c, x) => [
        { name: "Home", path: "/", body: [x.nav([["Tours", "#/"], ["Contact", "#/contact"]]),
          blocks.hero(c, { eyebrow: "Adventure tours · Hawaiʻi", title: "FLY OVER VOLCANOES. SWIM WITH MANTAS.", text: "The islands' wildest adventures with expert local operators. Book in seconds.", actions: [blocks.primaryBtn(c, "Book an adventure", "#/")], image: x.p(1) }),
          blocks.ticker(c, { items: ["Helicopter flights", "Volcano hikes", "Manta night dives", "Zipline courses", "ATV rides", "Shark cage tours"] }),
          x.tours("Adventures", { count: 6 }),
          blocks.checklist(c, { title: "Why book with us", items: ["Only licensed, insured operators", "Secure booking through FareHarbor", "The operator's own price", "Local advice before you go", "Instant confirmation", "Tours on every island"], bg: c.surface }),
          blocks.steps(c, { title: "How booking works", items: HI_STEPS }),
          blocks.reviewCards(c, { title: "From our travelers", items: HI_REVIEWS, bg: c.surface }), x.footer] },
        { name: "Contact", path: "/contact", body: [x.nav([["Tours", "#/"], ["Contact", "#/contact"]]), x.contactIntro, x.contact, blocks.faqs(c, { items: HI_FAQ, bg: c.surface }), x.footer] },
      ],
    },
    {
      id: "reef", name: "Hawaii tours · Reef", motion: "fresh",
      description: "For agencies reselling FareHarbor tours: bright turquoise for snorkel trips, boat tours and beach days, with office hours.",
      c: { bg: "#f2fbfb", surface: "#dcf3f4", text: "#06303a", muted: "#45707a", font: web("Nunito"), radius: 22, primary: "#0e7490", onPrimary: "#ffffff" }, heading: web("Rubik"), menu: { variant: "pill" },
      pages: (c, x) => [
        { name: "Home", path: "/", body: [x.nav(),
          blocks.hero(c, { eyebrow: "Snorkel · Sail · Explore", title: "Turtles, reefs and the bluest water you've ever seen", text: "The best ocean tours on every island, from operators we trust.", actions: [blocks.primaryBtn(c, "Find your tour", "#/")] }),
          x.tours("Ocean adventures", { count: 6 }),
          blocks.steps(c, { title: "How booking works", items: HI_STEPS, bg: c.surface }),
          blocks.photoWall(c, { title: "Under the surface", images: [3, 4, 5, 6, 7, 8].map(x.p) }),
          blocks.reviewCards(c, { title: "Happy snorkelers", items: HI_REVIEWS, bg: c.surface }),
          blocks.faqs(c, { items: HI_FAQ }), x.contact, x.footer] },
      ],
    },
    {
      id: "aloha-luxe", name: "Hawaii tours · Aloha Luxe", motion: "luxe",
      description: "For agencies reselling FareHarbor tours: black and gold for private charters, luxury sails and VIP experiences.",
      c: { bg: "#0f0d0b", surface: "#1b1815", text: "#f4ede4", muted: "#b8ab9a", font: FONTS.didot, radius: 2, primary: "#c9a45c", onPrimary: "#111111" }, heading: web("Cormorant Garamond"), menu: { variant: "centered" },
      pages: (c, x) => [
        { name: "Home", path: "/", body: [x.nav([["Experiences", "#/"], ["Contact", "#/contact"]]),
          blocks.hero(c, { layout: "split", eyebrow: "Private & small-group experiences", title: "Hawaiʻi, beautifully arranged", text: "Private charters, sunset champagne sails and helicopter tours, chosen for discerning travelers.", actions: [blocks.primaryBtn(c, "View experiences", "#/")], image: x.p(1) }),
          blocks.textBlock(c, { eyebrow: "Our promise", title: "Only the islands' finest", paragraphs: ["We personally vet every operator we recommend, so every moment of your trip feels effortless."], bg: c.surface }),
          x.tours("Signature experiences", { count: 6 }),
          blocks.bigQuote(c, { quote: "Every detail was perfect, from the private sail to the helicopter at sunset.", name: "Charlotte & James", role: "Anniversary trip, Maui" }),
          blocks.steps(c, { title: "Effortless booking", items: HI_STEPS, bg: c.surface }), x.footer] },
        { name: "Contact", path: "/contact", body: [x.nav([["Experiences", "#/"], ["Contact", "#/contact"]]), x.contactIntro, x.contact, x.footer] },
      ],
    },
  ];
  return looks.map((l) => ({
    id: `kiki-travel-hawaii-${l.id}`,
    name: l.name,
    category: I.travel!.label,
    description: l.description,
    create: () => {
      const c: Palette = { ...l.c, muted: readable(l.c.muted, [l.c.bg, l.c.surface]) };
      const dark = lum(c.bg) < 0.4;
      const p = (n: number) => photo(`kiki-hawaii-${l.id}-${n}`);
      const nav = (links: Link[] = [["Home", "#/"]]) => blocks.nav(c, name, links, ["Book a tour", "#/tours"], l.menu);
      const onePage = l.id === "sunset" || l.id === "reef";
      const footer = blocks.footer(c, { text: `© ${new Date().getFullYear()} ${name}. Tours are run and booked by licensed local operators.`, links: onePage ? [["Book a tour", "#/tours"]] : [["Contact", "#/contact"]], bg: c.surface });
      const contact = live("contact", c, "Questions? We're happy to help", dark, { hours: true });
      const contactIntro = blocks.textBlock(c, { eyebrow: "Contact", title: `Plan your Hawaii adventure with ${name}`, paragraphs: ["Tell us your dates and what you love, and we'll suggest the perfect tour."] });
      const tours = (title: string, more: Record<string, string | number> = {}) => live("partners", c, title, dark, more);
      const built = polish(buildDocument({ name, primaryColor: c.primary, fontFamily: c.font, background: c.bg, textColor: c.text, pages: l.pages(c, { nav, footer, contact, contactIntro, dark, tours, p }) }), l.motion);
      return readableDoc({ ...built, theme: { ...built.theme, headingFont: l.heading }, pages: built.pages.map((pg) => ({ ...pg, seo: pg.path === "/"
        ? { title: `${name} | Hawaii tours & activities`.slice(0, 60), description: "Book snorkel tours, sunset sails, luaus, helicopter flights and more across the Hawaiian islands, from trusted local operators.".slice(0, 160) }
        : { title: `${pg.name} | ${name}`.slice(0, 60), description: `${pg.name}: Hawaii tours and activities from ${name}.`.slice(0, 160) } })) });
    },
  }));
}

/** Every industry offers at least this many designs. */
export const DESIGNS_PER_INDUSTRY = 30;

/**
 * Every industry's 19 designs, then its specific kinds of business (a bakery, a barbershop…) in the styles that
 * suit them, then, where an industry still has fewer than 30, its kinds of business in more styles (taking turns).
 */
export function industryTemplates(businessName: string): Template[] {
  const name = businessName.trim() || "Your business";
  return Object.entries(I).flatMap(([key, ind]) => {
    const niches = NICHES[key] ?? [];
    const base = niches.reduce((t, n) => t + n.styles.length, STYLES.length);
    // More styles for the kinds of business, in turn, until the industry reaches 30
    const extra = niches.map((n) => ({ ...n, styles: [] as typeof n.styles }));
    const left = niches.map((n) => STYLES.map((s) => s.id as StyleId).filter((id) => !n.styles.includes(id)).sort((a, b) => (hash(n.id + a) % 97) - (hash(n.id + b) % 97)));
    for (let need = DESIGNS_PER_INDUSTRY - base, i = 0; need > 0 && left.some((l) => l.length); i++) {
      const k = i % niches.length;
      const sid = left[k]!.shift();
      if (sid) { extra[k]!.styles.push(sid); need--; }
    }
    return [...(key === "travel" ? hawaii(name) : []), ...build(key, ind, niches, name), ...build(key, ind, extra, name, false)];
  });
}

/** A small stable number from a string (to vary which styles each kind of business gets). */
const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

function build(key: string, ind: Industry, niches: Niche[], name: string, withStyles = true): Template[] {
  return [
    ...(withStyles ? STYLES : []).map((style) => ({
      id: `kiki-${key}-${style.id}`,
      name: style.name,
      category: ind.label,
      description: style.description,
      create: () => readableDoc(design(key, ind, style, name)),
    })),
    ...niches.flatMap((n) => n.styles.map((sid) => {
      const style = STYLES.find((x) => x.id === sid)!;
      const merged: Industry = { ...ind, ...n, label: ind.label, accents: n.accents ?? ind.accents, aboutTitle: n.aboutTitle ?? ind.aboutTitle,
        stats: n.stats ?? ind.stats, mainTitle: n.mainTitle ?? ind.mainTitle, cta: n.cta ?? ind.cta, menu: n.menu ?? ind.menu };
      return {
        id: `kiki-${key}-${n.id}-${sid}`,
        name: `${n.name} · ${style.name}`,
        category: ind.label,
        description: `${n.intro} ${style.description}`,
        create: () => readableDoc(design(`${key}-${n.id}`, merged, style, name)),
      };
    })),
  ];
}

/**
 * KIKI Studio's general layouts, placed with the matching KIKI industry (so a restaurant layout sits with
 * "Restaurants & cafés", not in a second food category). They're simpler typed-in designs, not linked to KIKI's live
 * tools (menu, bookings, shop), and their descriptions say so.
 */
const GENERAL_HOME: Record<string, string> = {
  restaurant: "restaurant", cafe: "restaurant", fitness: "fitness", "real-estate": "real_estate",
  photographer: "creative", "designer-portfolio": "creative", "creative-agency": "creative", consultant: "services",
  "online-store": "retail", "product-launch": "retail",
  florist: "retail", bakery: "restaurant", dental: "services", "law-firm": "services", musician: "creative",
  cleaning: "home_services", "personal-trainer": "fitness",
};
const GENERAL_OTHER: Record<string, string> = {
  "startup-landing": "Startups & apps", "saas-dark": "Startups & apps", "mobile-app": "Startups & apps", "coming-soon": "Startups & apps",
  conference: "Events & weddings", wedding: "Events & weddings", "wedding-planner": "Events & weddings", nonprofit: "Nonprofits & community", church: "Nonprofits & community",
  resume: "Personal & blogs", blog: "Personal & blogs", "link-in-bio": "Personal & blogs",
};
export function kikiGeneralTemplates(general: Template[]): Template[] {
  return general.map((t) => {
    const industry = GENERAL_HOME[t.id];
    const category = industry ? I[industry]!.label : GENERAL_OTHER[t.id] ?? "More layouts";
    return { ...t, id: `general-${t.id}`, category, description: industry ? `Simple layout: ${t.description} Its content is typed in, not linked to your KIKI tools.` : t.description };
  });
}
