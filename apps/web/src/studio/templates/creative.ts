import { FONTS } from "@kiki-studio/schema";
import { btn, col, h, img, p } from "./builder";
import * as B from "./blocks";
import type { Palette } from "./blocks";
import { site, type Template } from "./site";

const photo: Palette = {
  primary: "#e5e5e5", onPrimary: "#0a0a0a", bg: "#0a0a0a", surface: "#161616",
  text: "#f5f5f5", muted: "#8a8a8a", font: FONTS.helvetica, radius: 2,
};
const designer: Palette = {
  primary: "#ec4899", onPrimary: "#ffffff", bg: "#fffaf5", surface: "#fdeee6",
  text: "#1c1917", muted: "#78716c", font: FONTS.avenir, radius: 16,
};
const resume: Palette = {
  primary: "#2563eb", onPrimary: "#ffffff", bg: "#ffffff", surface: "#f3f6fb",
  text: "#0f172a", muted: "#64748b", font: FONTS.system, radius: 8,
};
const blog: Palette = {
  primary: "#b45309", onPrimary: "#ffffff", bg: "#fefcf8", surface: "#f6f0e6",
  text: "#292524", muted: "#78716c", font: FONTS.serif, radius: 6,
};
const bio: Palette = {
  primary: "#ffffff", onPrimary: "#5b21b6", bg: "#6d28d9", surface: "#7c3aed",
  text: "#ffffff", muted: "#ddd6fe", font: FONTS.avenir, radius: 999,
};

export const creativeTemplates: Template[] = [
  {
    id: "photographer",
    name: "Photographer",
    category: "Portfolio",
    description: "Dark, image-first gallery with an about page.",
    create: () => {
      const c = photo;
      const navbar = B.nav(c, "ELENA VOSS", [["Work", "#/"], ["About", "#/about"]], ["Book", "#/about"]);
      return site(c, "Elena Voss Photography", [
        {
          name: "Work",
          path: "/",
          body: [
            navbar,
            B.hero(c, {
              title: "Light, place & people.",
              text: "Editorial, travel and portrait photography based in Lisbon.",
            }),
            B.gallery(c, { images: ["photo-a", "photo-b", "photo-c", "photo-d", "photo-e", "photo-f"], minWidth: 320, height: 380 }),
            B.footer(c, { text: "© Elena Voss", links: [["Instagram", "#/"], ["Email", "mailto:hello@example.com"]] }),
          ],
        },
        {
          name: "About",
          path: "/about",
          body: [
            navbar,
            B.split(c, {
              eyebrow: "About",
              title: "Hi, I'm Elena.",
              text: "For ten years I've photographed people and places for magazines, brands and couples who want honest, timeless images.",
              image: "photographer-portrait",
              actions: [B.primaryBtn(c, "Check availability", "mailto:hello@example.com")],
            }),
            B.list(c, {
              title: "Packages",
              groups: [
                {
                  rows: [
                    { title: "Portrait session", text: "1 hour · 30 edited photos", right: "$350" },
                    { title: "Brand shoot", text: "Half day · 80 edited photos", right: "$1,200" },
                    { title: "Wedding", text: "Full day · 400+ edited photos", right: "from $3,800" },
                  ],
                },
              ],
            }),
            B.footer(c, { text: "© Elena Voss" }),
          ],
        },
      ]);
    },
  },
  {
    id: "designer-portfolio",
    name: "Designer Portfolio",
    category: "Portfolio",
    description: "Friendly, colorful case-study portfolio.",
    create: () => {
      const c = designer;
      return site(c, "Sam Rivera — Product Designer", [
        {
          name: "Home",
          path: "/",
          body: [
            B.nav(c, "sam rivera", [["Work", "#/"], ["About", "#/"]], ["Say hi", "mailto:sam@example.com"]),
            B.hero(c, {
              layout: "split",
              eyebrow: "Product designer",
              title: "I design apps people actually enjoy using.",
              text: "Currently helping fintech and health startups turn complex problems into simple, delightful products.",
              actions: [B.primaryBtn(c, "View case studies"), B.ghostBtn(c, "Download CV")],
              image: "designer-desk",
            }),
            B.cards(c, {
              title: "Case studies",
              items: [
                { image: "case-bank", title: "Pocket Bank", text: "Redesigned onboarding: +42% sign-ups", meta: "Mobile app" },
                { image: "case-health", title: "Pulse Health", text: "Patient dashboard used by 2M people", meta: "Web app" },
                { image: "case-travel", title: "Wander", text: "Trip planner from zero to launch", meta: "iOS · Android" },
              ],
            }),
            B.testimonials(c, {
              title: "Kind words",
              items: [{ quote: "Sam's work raised the bar for our whole team.", name: "Head of Product, Pocket Bank" }],
            }),
            B.cta(c, { title: "Have a product that needs love?", button: ["Let's work together", "mailto:sam@example.com"] }),
          ],
        },
      ]);
    },
  },
  {
    id: "resume",
    name: "Résumé / CV",
    category: "Personal",
    description: "Clean online résumé with experience and skills.",
    create: () => {
      const c = resume;
      return site(c, "Jordan Lee — Résumé", [
        {
          name: "Résumé",
          path: "/",
          body: [
            B.section(
              c,
              [
                img("resume-avatar", "Portrait", { height: 120, maxWidth: 120, borderRadius: 999 }),
                h("Jordan Lee", 1, { fontSize: 44, fontWeight: 800, textAlign: "center", color: c.text }),
                p("Full-stack developer · Austin, TX", { fontSize: 18, color: c.muted, textAlign: "center" }),
                B.primaryBtn(c, "Download PDF"),
              ],
              { center: true, py: 72, gap: 16 },
            ),
            B.list(c, {
              title: "Experience",
              groups: [
                {
                  rows: [
                    { left: "2022 – now", title: "Senior Engineer · Brightwave", text: "Lead a team of 5 building the customer platform." },
                    { left: "2019 – 2022", title: "Engineer · Kitestring", text: "Built payments and reporting used by 40k businesses." },
                    { left: "2017 – 2019", title: "Junior Developer · Pixel Farm", text: "Websites and apps for local clients." },
                  ],
                },
              ],
              bg: c.surface,
            }),
            B.features(c, {
              title: "Skills",
              items: [
                { title: "Frontend", text: "React, TypeScript, CSS, accessibility" },
                { title: "Backend", text: "Node.js, PostgreSQL, APIs" },
                { title: "Tools", text: "AWS, Docker, CI/CD, Figma" },
              ],
            }),
            B.contact(c, { title: "Get in touch", lines: ["jordan@example.com", "linkedin.com/in/jordanlee"] }),
          ],
        },
      ]);
    },
  },
  {
    id: "blog",
    name: "Blog / Magazine",
    category: "Personal",
    description: "Warm editorial layout with featured posts.",
    create: () => {
      const c = blog;
      return site(c, "The Slow Table", [
        {
          name: "Home",
          path: "/",
          body: [
            B.nav(c, "The Slow Table", [["Recipes", "#/"], ["Stories", "#/"], ["About", "#/"]], ["Subscribe", "#/"]),
            B.hero(c, {
              eyebrow: "Featured story",
              title: "What my grandmother taught me about bread",
              text: "On patience, flour-dusted mornings and the recipe that's been in our family for 80 years.",
              actions: [B.primaryBtn(c, "Read the story")],
              image: "blog-bread",
            }),
            B.cards(c, {
              title: "Latest posts",
              items: [
                { image: "blog-soup", title: "Five soups for cold nights", text: "Simple, hearty and ready in under an hour.", meta: "Recipes · 6 min read" },
                { image: "blog-market", title: "A morning at the farmers' market", text: "What's in season and how to cook it.", meta: "Stories · 4 min read" },
                { image: "blog-cake", title: "The only lemon cake you need", text: "Bright, tender and foolproof.", meta: "Recipes · 5 min read" },
              ],
            }),
            B.cta(c, { title: "Get new stories every Sunday", text: "Join 12,000 readers. No spam, ever.", button: ["Subscribe", "#/"] }),
            B.footer(c, { text: "© The Slow Table" }),
          ],
        },
      ]);
    },
  },
  {
    id: "link-in-bio",
    name: "Link in Bio",
    category: "Personal",
    description: "Mobile-first page of links for social profiles.",
    create: () => {
      const c = bio;
      const link = (label: string) =>
        btn(label, "#/", { backgroundColor: c.surface, color: c.text, paddingY: 16, paddingX: 20, borderRadius: 14, fontWeight: 600 });
      return site(
        c,
        "@mayacreates",
        [
          {
            name: "Links",
            path: "/",
            body: [
              col(
                [
                  img("bio-avatar", "Profile photo", { height: 112, maxWidth: 112, borderRadius: 999 }),
                  h("Maya Chen", 1, { fontSize: 28, fontWeight: 800, textAlign: "center" }),
                  p("Illustrator · Coffee lover · Making things daily ✨", { color: c.muted, textAlign: "center" }),
                  link("🎨  My latest illustration pack"),
                  link("🛍️  Shop prints"),
                  link("▶️  YouTube tutorials"),
                  link("📩  Work with me"),
                  p("© Maya Chen", { color: c.muted, textAlign: "center", fontSize: 13 }),
                ],
                { maxWidth: 480, paddingY: 64, paddingX: 24 },
                { gap: 14, align: "stretch" },
              ),
            ],
          },
        ],
        { web: true, desktop: false, mobile: true },
      );
    },
  },
];

