import { FONTS } from "@kiki-studio/schema";
import { col, h, p, row } from "./builder";
import * as B from "./blocks";
import type { Palette } from "./blocks";
import { site, type Template } from "./site";

const conference: Palette = {
  primary: "#8b5cf6", onPrimary: "#ffffff", bg: "#0f0a1f", surface: "#1a1333",
  text: "#f5f3ff", muted: "#a5a0c4", font: FONTS.avenir, radius: 12,
};
const wedding: Palette = {
  primary: "#9f7a5a", onPrimary: "#ffffff", bg: "#fdfaf6", surface: "#f5ede4",
  text: "#3f3328", muted: "#8b7b6b", font: FONTS.didot, radius: 2,
};
const nonprofit: Palette = {
  primary: "#059669", onPrimary: "#ffffff", bg: "#ffffff", surface: "#ecfdf5",
  text: "#064e3b", muted: "#4b6b60", font: FONTS.system, radius: 10,
};
const mobileApp: Palette = {
  primary: "#f43f5e", onPrimary: "#ffffff", bg: "#fff7f8", surface: "#ffe4e8",
  text: "#1f1720", muted: "#7b6670", font: FONTS.avenir, radius: 20,
};
const comingSoon: Palette = {
  primary: "#22d3ee", onPrimary: "#05202a", bg: "#05131a", surface: "#0b2530",
  text: "#ecfeff", muted: "#7fb3c0", font: FONTS.mono, radius: 8,
};

export const communityTemplates: Template[] = [
  {
    id: "conference",
    name: "Conference",
    category: "Events",
    description: "Tech event with speakers and a schedule page.",
    create: () => {
      const c = conference;
      const navbar = B.nav(c, "FUTURE/26", [["Home", "#/"], ["Schedule", "#/schedule"]], ["Get tickets", "#/"]);
      return site(c, "Future Conference 2026", [
        {
          name: "Home",
          path: "/",
          body: [
            navbar,
            B.hero(c, {
              eyebrow: "June 12–14 · San Francisco",
              title: "Where the next decade of tech gets built",
              text: "Three days, 60 speakers and 3,000 builders shaping what comes next.",
              actions: [B.primaryBtn(c, "Get your ticket"), B.ghostBtn(c, "See schedule", "#/schedule")],
            }),
            B.stats(c, { items: [["60", "Speakers"], ["3", "Days"], ["40", "Workshops"], ["3k", "Attendees"]], bg: c.surface }),
            B.cards(c, {
              title: "Featured speakers",
              items: [
                { image: "speaker-1", title: "Dr. Ana Ortiz", text: "AI Research Lead" },
                { image: "speaker-2", title: "Marcus Bell", text: "Founder, Stackline" },
                { image: "speaker-3", title: "Yuki Tanaka", text: "Design Director" },
                { image: "speaker-4", title: "Leo Grant", text: "VP Engineering" },
              ],
              minWidth: 220,
            }),
            B.pricing(c, {
              title: "Tickets",
              tiers: [
                { name: "Online", price: "$99", features: ["Livestream of all talks", "Recordings"] },
                { name: "In person", price: "$699", features: ["All talks & workshops", "Meals", "After-party"], featured: true, cta: "Buy ticket" },
              ],
            }),
            B.footer(c, { text: "© Future Conference" }),
          ],
        },
        {
          name: "Schedule",
          path: "/schedule",
          body: [
            navbar,
            B.list(c, {
              title: "Schedule",
              groups: [
                {
                  name: "Day 1 · Thursday",
                  rows: [
                    { left: "9:00", title: "Opening keynote", text: "Dr. Ana Ortiz" },
                    { left: "11:00", title: "Designing for AI products", text: "Yuki Tanaka" },
                    { left: "14:00", title: "Scaling engineering teams", text: "Leo Grant" },
                  ],
                },
                {
                  name: "Day 2 · Friday",
                  rows: [
                    { left: "9:30", title: "From zero to IPO", text: "Marcus Bell" },
                    { left: "13:00", title: "Workshops", text: "Choose from 12 hands-on sessions" },
                  ],
                },
              ],
            }),
          ],
        },
      ]);
    },
  },
  {
    id: "wedding",
    name: "Wedding",
    category: "Events",
    description: "Romantic wedding site with story, details and RSVP.",
    create: () => {
      const c = wedding;
      return site(c, "Olivia & Noah", [
        {
          name: "Home",
          path: "/",
          body: [
            B.hero(c, {
              eyebrow: "We're getting married",
              title: "Olivia & Noah",
              text: "September 20, 2026 · Napa Valley, California",
              actions: [B.primaryBtn(c, "RSVP")],
              image: "wedding-couple",
            }),
            B.textBlock(c, {
              eyebrow: "Our story",
              title: "How it started",
              paragraphs: [
                "We met on a rainy Tuesday in a bookshop, both reaching for the last copy of the same novel. Neither of us bought it. We went for coffee instead.",
                "Seven years, two cities and one very patient dog later, we can't wait to celebrate with the people we love most.",
              ],
            }),
            B.list(c, {
              title: "The day",
              groups: [
                {
                  rows: [
                    { left: "4:00 pm", title: "Ceremony", text: "The Olive Grove, Silverleaf Estate" },
                    { left: "5:30 pm", title: "Cocktail hour", text: "Garden terrace" },
                    { left: "7:00 pm", title: "Dinner & dancing", text: "The Barn" },
                  ],
                },
              ],
              bg: c.surface,
            }),
            B.gallery(c, { images: ["wedding-1", "wedding-2", "wedding-3"], height: 320 }),
            B.cta(c, { title: "Will you join us?", text: "Please RSVP by August 1.", button: ["RSVP now", "#/"] }),
          ],
        },
      ]);
    },
  },
  {
    id: "nonprofit",
    name: "Nonprofit",
    category: "Business",
    description: "Mission-driven charity page with impact and donations.",
    create: () => {
      const c = nonprofit;
      return site(c, "Clear Water Project", [
        {
          name: "Home",
          path: "/",
          body: [
            B.nav(c, "Clear Water", [["Our work", "#/"], ["Impact", "#/"], ["About", "#/"]], ["Donate", "#/"]),
            B.hero(c, {
              layout: "split",
              title: "Clean water for every village",
              text: "We build wells and water systems with local communities, so families can spend less time carrying water and more time living.",
              actions: [B.primaryBtn(c, "Donate today"), B.ghostBtn(c, "See our impact")],
              image: "water-well",
            }),
            B.stats(c, { items: [["420", "Wells built"], ["310k", "People served"], ["14", "Countries"], ["92%", "Goes to projects"]], bg: c.surface }),
            B.features(c, {
              title: "How your gift helps",
              items: [
                { icon: "💧", title: "$25", text: "Gives one person clean water for life." },
                { icon: "🏘️", title: "$500", text: "Repairs a well for an entire village." },
                { icon: "🛠️", title: "$5,000", text: "Builds a brand new water system." },
              ],
            }),
            B.cta(c, { title: "Every drop counts", text: "100% of public donations fund water projects.", button: ["Give now", "#/"] }),
            B.footer(c, { text: "© Clear Water Project · Registered charity" }),
          ],
        },
      ]);
    },
  },
  {
    id: "mobile-app",
    name: "Mobile App",
    category: "App",
    description: "App showcase with features and download buttons.",
    create: () => {
      const c = mobileApp;
      const store = (label: string) => B.primaryBtn(c, label, "#/", { backgroundColor: c.text, color: "#ffffff" });
      return site(
        c,
        "Habitly",
        [
          {
            name: "Home",
            path: "/",
            body: [
              B.nav(c, "habitly", [["Features", "#/"], ["Reviews", "#/"]], ["Download", "#/"]),
              B.hero(c, {
                layout: "split",
                eyebrow: "#1 in Health & Fitness",
                title: "Build habits that actually stick",
                text: "Tiny daily goals, gentle reminders and streaks that keep you motivated. Free on iPhone and Android.",
                actions: [store(" App Store"), store("▶ Google Play")],
                image: "app-phone",
              }),
              B.features(c, {
                title: "Small steps, big change",
                items: [
                  { icon: "🔔", title: "Smart reminders", text: "Nudges at the moment you're most likely to follow through." },
                  { icon: "🔥", title: "Streaks", text: "Watch your progress grow day after day." },
                  { icon: "👯", title: "Buddies", text: "Keep each other accountable with friends." },
                ],
              }),
              B.testimonials(c, {
                title: "4.9 ★ from 80,000 reviews",
                items: [
                  { quote: "I've meditated 200 days in a row. Never thought I'd say that.", name: "Ren, iPhone" },
                  { quote: "Simple, beautiful and it just works.", name: "Carla, Android" },
                ],
              }),
              B.cta(c, { title: "Start your first streak today", button: ["Download free", "#/"] }),
            ],
          },
        ],
        { web: true, desktop: false, mobile: true },
      );
    },
  },
  {
    id: "coming-soon",
    name: "Coming Soon",
    category: "App",
    description: "Teaser page to collect a waitlist before launch.",
    create: () => {
      const c = comingSoon;
      return site(c, "Project Helix", [
        {
          name: "Home",
          path: "/",
          body: [
            B.section(
              c,
              [
                p("// launching spring 2027", { color: c.primary, textAlign: "center" }),
                h("Something new is coming.", 1, { fontSize: 60, fontWeight: 800, textAlign: "center", lineHeight: 1.05, color: c.text, maxWidth: 820 }),
                p("Helix is a new way to write, run and share code with your team. Join the waitlist to get early access.", {
                  fontSize: 19, color: c.muted, textAlign: "center", maxWidth: 600,
                }),
                B.primaryBtn(c, "Join the waitlist", "mailto:waitlist@example.com"),
                row(
                  [["2,431", "on the waitlist"], ["Q2", "beta"], ["Free", "for early users"]].map(([v, l]) =>
                    col(
                      [h(v!, 3, { fontSize: 28, color: c.primary, textAlign: "center" }), p(l!, { color: c.muted, textAlign: "center", fontSize: 14 })],
                      { minWidth: 140 },
                      { gap: 2, align: "center" },
                    ),
                  ),
                  { paddingY: 24 },
                  { gap: 40, justify: "center" },
                ),
              ],
              { center: true, gap: 24, minHeight: 720 },
            ),
          ],
        },
      ]);
    },
  },
];
