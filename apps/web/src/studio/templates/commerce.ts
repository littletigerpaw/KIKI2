import { FONTS } from "@kiki-studio/schema";
import * as B from "./blocks";
import type { Palette } from "./blocks";
import { site, type Template } from "./site";

const store: Palette = {
  primary: "#111111", onPrimary: "#ffffff", bg: "#ffffff", surface: "#f5f5f4",
  text: "#111111", muted: "#71717a", font: FONTS.helvetica, radius: 0,
};
const product: Palette = {
  primary: "#16a34a", onPrimary: "#ffffff", bg: "#f7fdf9", surface: "#e8f6ee",
  text: "#052e16", muted: "#4b6357", font: FONTS.avenir, radius: 14,
};
const restaurant: Palette = {
  primary: "#b91c1c", onPrimary: "#ffffff", bg: "#1a1410", surface: "#251d17",
  text: "#f8f1e7", muted: "#c2b4a3", font: FONTS.didot, radius: 2,
};
const cafe: Palette = {
  primary: "#7c4a2d", onPrimary: "#ffffff", bg: "#fbf6ef", surface: "#f1e6d8",
  text: "#3b2416", muted: "#8a6f5c", font: FONTS.palatino, radius: 12,
};
const fitness: Palette = {
  primary: "#facc15", onPrimary: "#0a0a0a", bg: "#0a0a0a", surface: "#171717",
  text: "#fafafa", muted: "#a1a1aa", font: FONTS.futura, radius: 6,
};

export const commerceTemplates: Template[] = [
  {
    id: "online-store",
    name: "Online Store",
    category: "Shop",
    description: "Minimal storefront with product grid and collections.",
    create: () => {
      const c = store;
      return site(c, "Forme Goods", [
        {
          name: "Shop",
          path: "/",
          body: [
            B.nav(c, "FORME", [["New", "#/"], ["Women", "#/"], ["Men", "#/"], ["Home", "#/"]], ["Cart (0)", "#/"]),
            B.hero(c, {
              layout: "split",
              eyebrow: "Autumn collection",
              title: "Made well. Made to last.",
              text: "Everyday essentials in natural fabrics, designed in-house and made in small batches.",
              actions: [B.primaryBtn(c, "Shop the collection")],
              image: "store-hero",
              bg: c.surface,
            }),
            B.cards(c, {
              title: "Bestsellers",
              items: [
                { image: "product-sweater", title: "Merino crew sweater", meta: "$128", button: "Add to cart" },
                { image: "product-tote", title: "Canvas tote", meta: "$48", button: "Add to cart" },
                { image: "product-mug", title: "Stoneware mug", meta: "$26", button: "Add to cart" },
                { image: "product-throw", title: "Wool throw", meta: "$160", button: "Add to cart" },
              ],
              minWidth: 220,
              imageHeight: 280,
            }),
            B.features(c, {
              title: "Why Forme",
              items: [
                { icon: "🚚", title: "Free shipping", text: "On every order over $75." },
                { icon: "↩️", title: "30-day returns", text: "Changed your mind? No problem." },
                { icon: "🌱", title: "Responsibly made", text: "Natural fibers and fair factories." },
              ],
            }),
            B.footer(c, { text: "© Forme Goods", links: [["Shipping", "#/"], ["Returns", "#/"], ["Contact", "#/"]] }),
          ],
        },
      ]);
    },
  },
  {
    id: "product-launch",
    name: "Product Launch",
    category: "Shop",
    description: "Single-product page with benefits, reviews and pre-order.",
    create: () => {
      const c = product;
      return site(c, "Aura Bottle", [
        {
          name: "Home",
          path: "/",
          body: [
            B.nav(c, "aura", [["Features", "#/"], ["Reviews", "#/"]], ["Pre-order", "#/"]),
            B.hero(c, {
              eyebrow: "Shipping in March",
              title: "The water bottle that cleans itself",
              text: "Aura uses UV-C light to purify your water and bottle every two hours. Just fill, sip and go.",
              actions: [B.primaryBtn(c, "Pre-order · $79"), B.ghostBtn(c, "How it works")],
              image: "product-bottle",
            }),
            B.split(c, {
              title: "99.9% of bacteria, gone.",
              text: "A tap of the cap starts a 60-second purification cycle. No filters, no chemicals, no aftertaste.",
              image: "bottle-detail",
              bg: c.surface,
            }),
            B.stats(c, { items: [["24h", "Cold"], ["12h", "Hot"], ["60s", "Purify"], ["2 mo", "Battery"]] }),
            B.testimonials(c, {
              title: "What early testers say",
              items: [
                { quote: "I take it hiking, to the gym, everywhere. Game changer.", name: "Priya S." },
                { quote: "Finally a bottle that doesn't smell after a week.", name: "Tom W." },
              ],
            }),
            B.cta(c, { title: "Be first in line", text: "Pre-order now and save 20%.", button: ["Pre-order Aura", "#/"] }),
          ],
        },
      ]);
    },
  },
  {
    id: "restaurant",
    name: "Restaurant",
    category: "Food & Drink",
    description: "Moody fine-dining site with a full menu page.",
    create: () => {
      const c = restaurant;
      const navbar = B.nav(c, "OSTERIA LUNA", [["Home", "#/"], ["Menu", "#/menu"]], ["Reserve", "#/"]);
      const foot = B.footer(c, { text: "Osteria Luna · 48 Vine Street · Tue–Sun 5pm–11pm" });
      return site(c, "Osteria Luna", [
        {
          name: "Home",
          path: "/",
          body: [
            navbar,
            B.hero(c, {
              eyebrow: "Since 1998",
              title: "Handmade pasta & wood-fired dishes",
              text: "Seasonal Italian cooking in the heart of the old town.",
              actions: [B.primaryBtn(c, "Book a table"), B.ghostBtn(c, "View menu", "#/menu")],
              image: "restaurant-hero",
            }),
            B.split(c, {
              eyebrow: "Our story",
              title: "A family kitchen, three generations strong",
              text: "Every dish starts with local produce and recipes passed down from Nonna Lucia. Pasta is rolled by hand every morning.",
              image: "restaurant-chef",
              bg: c.surface,
            }),
            B.gallery(c, { images: ["food-1", "food-2", "food-3"], height: 300 }),
            B.contact(c, {
              title: "Visit us",
              lines: ["48 Vine Street, Old Town", "Tuesday – Sunday · 5pm – 11pm", "(555) 012-3344"],
              button: ["Reserve a table", "#/"],
            }),
            foot,
          ],
        },
        {
          name: "Menu",
          path: "/menu",
          body: [
            navbar,
            B.list(c, {
              title: "Menu",
              subtitle: "Seasonal · changes weekly",
              groups: [
                {
                  name: "Antipasti",
                  rows: [
                    { title: "Burrata", text: "Heirloom tomato, basil, olive oil", right: "$16" },
                    { title: "Arancini", text: "Saffron risotto, mozzarella", right: "$12" },
                  ],
                },
                {
                  name: "Pasta",
                  rows: [
                    { title: "Tagliatelle al ragù", text: "Slow-cooked beef & pork", right: "$24" },
                    { title: "Cacio e pepe", text: "Pecorino, black pepper", right: "$21" },
                  ],
                },
                {
                  name: "Dolci",
                  rows: [{ title: "Tiramisu", text: "Espresso, mascarpone, cocoa", right: "$11" }],
                },
              ],
            }),
            foot,
          ],
        },
      ]);
    },
  },
  {
    id: "cafe",
    name: "Coffee Shop",
    category: "Food & Drink",
    description: "Cozy café page with menu, hours and location.",
    create: () => {
      const c = cafe;
      return site(c, "Little Bean Café", [
        {
          name: "Home",
          path: "/",
          body: [
            B.nav(c, "Little Bean", [["Menu", "#/"], ["Visit", "#/"]], ["Order ahead", "#/"]),
            B.hero(c, {
              layout: "split",
              title: "Good coffee, slow mornings.",
              text: "Small-batch roasts, fresh pastries and a quiet corner to call your own.",
              actions: [B.primaryBtn(c, "Order ahead"), B.ghostBtn(c, "See the menu")],
              image: "cafe-latte",
            }),
            B.list(c, {
              title: "Today's menu",
              groups: [
                {
                  name: "Coffee",
                  rows: [
                    { title: "Flat white", right: "$4.50" },
                    { title: "Oat latte", right: "$5.25" },
                    { title: "Cold brew", right: "$4.75" },
                  ],
                },
                {
                  name: "Bakery",
                  rows: [
                    { title: "Butter croissant", right: "$3.75" },
                    { title: "Cardamom bun", right: "$4.25" },
                  ],
                },
              ],
              bg: c.surface,
            }),
            B.gallery(c, { images: ["cafe-1", "cafe-2", "cafe-3", "cafe-4"], minWidth: 220, height: 240 }),
            B.contact(c, { title: "Come say hi", lines: ["221 Maple Ave", "Mon–Fri 7am–4pm · Sat–Sun 8am–3pm"] }),
          ],
        },
      ]);
    },
  },
  {
    id: "fitness",
    name: "Gym & Fitness",
    category: "Business",
    description: "High-energy gym site with classes and memberships.",
    create: () => {
      const c = fitness;
      return site(c, "Ironworks Gym", [
        {
          name: "Home",
          path: "/",
          body: [
            B.nav(c, "IRONWORKS", [["Classes", "#/"], ["Coaches", "#/"], ["Pricing", "#/"]], ["Free trial", "#/"]),
            B.hero(c, {
              eyebrow: "First week free",
              title: "Stronger every single week.",
              text: "Coached strength, conditioning and boxing classes for every level.",
              actions: [B.primaryBtn(c, "Claim free week"), B.ghostBtn(c, "View timetable")],
              image: "gym-hero",
            }),
            B.cards(c, {
              title: "Classes",
              items: [
                { image: "gym-strength", title: "Strength", text: "Barbell basics to advanced lifting." },
                { image: "gym-hiit", title: "HIIT", text: "45 minutes. Maximum effort." },
                { image: "gym-boxing", title: "Boxing", text: "Technique, pads and conditioning." },
              ],
            }),
            B.pricing(c, {
              title: "Memberships",
              tiers: [
                { name: "Off-peak", price: "$39", period: "per month", features: ["Gym access 10am–4pm", "2 classes / week"] },
                { name: "Unlimited", price: "$69", period: "per month", features: ["24/7 access", "Unlimited classes", "Free towel service"], featured: true, cta: "Join now" },
                { name: "Coaching", price: "$199", period: "per month", features: ["Everything in Unlimited", "Weekly 1:1 coaching", "Nutrition plan"] },
              ],
            }),
            B.cta(c, { title: "Your first week is on us", button: ["Start free trial", "#/"] }),
          ],
        },
      ]);
    },
  },
];
