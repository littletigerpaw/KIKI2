import { FONTS } from "@kiki-studio/schema";
import * as B from "./blocks";
import type { Palette } from "./blocks";
import { site, type Template } from "./site";

const startup: Palette = {
  primary: "#4f46e5", onPrimary: "#ffffff", bg: "#ffffff", surface: "#f4f5fb",
  text: "#111827", muted: "#6b7280", font: FONTS.system, radius: 10,
};
const saas: Palette = {
  primary: "#0ea5e9", onPrimary: "#ffffff", bg: "#0b1120", surface: "#131c31",
  text: "#f1f5f9", muted: "#94a3b8", font: FONTS.avenir, radius: 12,
};
const agency: Palette = {
  primary: "#f97316", onPrimary: "#111111", bg: "#111111", surface: "#1c1c1c",
  text: "#fafafa", muted: "#a3a3a3", font: FONTS.futura, radius: 0,
};
const consultant: Palette = {
  primary: "#1e3a5f", onPrimary: "#ffffff", bg: "#fbfaf7", surface: "#f0ede6",
  text: "#1f2937", muted: "#5f6673", font: FONTS.palatino, radius: 4,
};
const realEstate: Palette = {
  primary: "#0f766e", onPrimary: "#ffffff", bg: "#ffffff", surface: "#f1f7f6",
  text: "#0f172a", muted: "#64748b", font: FONTS.helvetica, radius: 8,
};

export const businessTemplates: Template[] = [
  {
    id: "startup-landing",
    name: "Startup Landing",
    category: "Business",
    description: "Bold hero, features, social proof and pricing page.",
    create: () => {
      const c = startup;
      const navbar = B.nav(c, "Launchly", [["Features", "#/"], ["Pricing", "#/pricing"]], ["Get started", "#/pricing"]);
      return site(c, "Launchly", [
        {
          name: "Home",
          path: "/",
          body: [
            navbar,
            B.hero(c, {
              eyebrow: "New · Version 2.0 is here",
              title: "Ship your idea this weekend, not next quarter",
              text: "Launchly gives your team everything it needs to go from idea to paying customers in days.",
              actions: [B.primaryBtn(c, "Start free trial", "#/pricing"), B.ghostBtn(c, "Watch demo")],
              image: "startup-dashboard",
            }),
            B.logos(c, { label: "Trusted by teams at", names: ["Northwind", "Acme", "Globex", "Initech", "Umbrella"] }),
            B.features(c, {
              title: "Everything you need to launch",
              subtitle: "Stop duct-taping tools together. One platform, zero headaches.",
              items: [
                { icon: "⚡", title: "Lightning fast", text: "Pages load in under a second, anywhere in the world." },
                { icon: "🔒", title: "Secure by default", text: "Bank-grade encryption and automatic backups." },
                { icon: "📈", title: "Built to grow", text: "Analytics that show you exactly what's working." },
              ],
            }),
            B.testimonials(c, {
              title: "Loved by founders",
              items: [
                { quote: "We launched in four days. Our old process took four months.", name: "Maya R., Founder" },
                { quote: "The easiest decision our team made this year.", name: "Daniel K., CTO" },
              ],
            }),
            B.cta(c, { title: "Ready to launch?", text: "Free for 14 days. No credit card required.", button: ["Get started", "#/pricing"] }),
            B.footer(c, { text: "© Launchly", links: [["Privacy", "#/"], ["Terms", "#/"]] }),
          ],
        },
        {
          name: "Pricing",
          path: "/pricing",
          body: [
            navbar,
            B.pricing(c, {
              title: "Simple, honest pricing",
              subtitle: "Start free. Upgrade when you're ready.",
              tiers: [
                { name: "Starter", price: "$0", period: "forever", features: ["1 project", "Community support"] },
                { name: "Pro", price: "$29", period: "per month", features: ["Unlimited projects", "Custom domain", "Priority support"], featured: true, cta: "Start free trial" },
                { name: "Team", price: "$99", period: "per month", features: ["Everything in Pro", "10 team seats", "SSO"] },
              ],
            }),
            B.footer(c, { text: "© Launchly" }),
          ],
        },
      ]);
    },
  },
  {
    id: "saas-dark",
    name: "SaaS Product",
    category: "Business",
    description: "Sleek dark theme with split hero, stats and pricing.",
    create: () => {
      const c = saas;
      return site(c, "Nimbus Cloud", [
        {
          name: "Home",
          path: "/",
          body: [
            B.nav(c, "nimbus", [["Product", "#/"], ["Docs", "#/"], ["Pricing", "#/"]], ["Sign in", "#/"]),
            B.hero(c, {
              layout: "split",
              eyebrow: "Cloud infrastructure",
              title: "Deploy in seconds. Scale forever.",
              text: "Nimbus runs your apps on a global edge network so you can focus on building, not servers.",
              actions: [B.primaryBtn(c, "Deploy now"), B.ghostBtn(c, "Read the docs")],
              image: "saas-servers",
            }),
            B.stats(c, { items: [["99.99%", "Uptime"], ["35", "Regions"], ["2ms", "Avg. latency"], ["10k+", "Teams"]], bg: c.surface }),
            B.features(c, {
              title: "Built for developers",
              items: [
                { icon: "🚀", title: "Git push to deploy", text: "Every commit gets its own preview URL." },
                { icon: "🌍", title: "Global edge", text: "Your code runs close to every user." },
                { icon: "🛡️", title: "DDoS protection", text: "Always on, at no extra cost." },
              ],
            }),
            B.pricing(c, {
              title: "Pay for what you use",
              tiers: [
                { name: "Hobby", price: "Free", features: ["3 apps", "Shared CPU"] },
                { name: "Scale", price: "$20", period: "per member / month", features: ["Unlimited apps", "Autoscaling", "Analytics"], featured: true },
                { name: "Enterprise", price: "Custom", features: ["SLA", "Dedicated support", "Audit logs"], cta: "Contact sales" },
              ],
            }),
            B.footer(c, { text: "© Nimbus Cloud Inc.", links: [["Status", "#/"], ["Security", "#/"]] }),
          ],
        },
      ]);
    },
  },
  {
    id: "creative-agency",
    name: "Creative Agency",
    category: "Business",
    description: "High-contrast studio site with work and contact pages.",
    create: () => {
      const c = agency;
      const navbar = B.nav(c, "STUDIO/NORTH", [["Home", "#/"], ["Work", "#/work"], ["Contact", "#/contact"]]);
      const foot = B.footer(c, { text: "© Studio North — Brand · Web · Motion" });
      return site(c, "Studio North", [
        {
          name: "Home",
          path: "/",
          body: [
            navbar,
            B.hero(c, {
              eyebrow: "Independent design studio",
              title: "We make brands impossible to ignore.",
              text: "Strategy, identity and digital experiences for companies with something to say.",
              actions: [B.primaryBtn(c, "See our work", "#/work"), B.ghostBtn(c, "Start a project", "#/contact")],
            }),
            B.gallery(c, { images: ["agency-1", "agency-2", "agency-3"], height: 360 }),
            B.features(c, {
              title: "What we do",
              items: [
                { title: "Brand identity", text: "Names, logos and visual systems that last." },
                { title: "Websites", text: "Fast, beautiful sites that convert." },
                { title: "Motion", text: "Animation and film that tells your story." },
              ],
            }),
            B.cta(c, { title: "Got a project in mind?", button: ["Let's talk", "#/contact"] }),
            foot,
          ],
        },
        {
          name: "Work",
          path: "/work",
          body: [
            navbar,
            B.cards(c, {
              title: "Selected work",
              items: [
                { image: "work-coffee", title: "Ember Coffee", text: "Rebrand and packaging" },
                { image: "work-fashion", title: "Linea", text: "E-commerce website" },
                { image: "work-tech", title: "Orbit", text: "Product launch film" },
                { image: "work-hotel", title: "Casa Mar", text: "Hotel identity" },
              ],
              minWidth: 420,
              imageHeight: 320,
            }),
            foot,
          ],
        },
        {
          name: "Contact",
          path: "/contact",
          body: [
            navbar,
            B.contact(c, {
              title: "Let's make something great",
              text: "Tell us about your project and we'll reply within one business day.",
              lines: ["hello@studionorth.co", "+1 (555) 014-2290", "12 Harbor St, Portland"],
              button: ["Email us", "mailto:hello@studionorth.co"],
            }),
            foot,
          ],
        },
      ]);
    },
  },
  {
    id: "consultant",
    name: "Consultant",
    category: "Business",
    description: "Elegant, trustworthy page for coaches and advisors.",
    create: () => {
      const c = consultant;
      return site(c, "Clara Hughes Advisory", [
        {
          name: "Home",
          path: "/",
          body: [
            B.nav(c, "Clara Hughes", [["Services", "#/"], ["About", "#/"]], ["Book a call", "#/"]),
            B.hero(c, {
              layout: "split",
              title: "Clear strategy for growing businesses",
              text: "I help founders and leadership teams make confident decisions about growth, hiring and operations.",
              actions: [B.primaryBtn(c, "Book a free consultation")],
              image: "consultant-portrait",
            }),
            B.features(c, {
              title: "How I can help",
              items: [
                { title: "Growth strategy", text: "A practical 12-month plan built around your numbers." },
                { title: "Leadership coaching", text: "One-on-one sessions for founders and executives." },
                { title: "Operations review", text: "Find what's slowing your team down, and fix it." },
              ],
            }),
            B.testimonials(c, {
              title: "Client stories",
              items: [
                { quote: "Clara helped us double revenue without doubling headcount.", name: "James P., CEO" },
                { quote: "Calm, sharp and incredibly practical.", name: "Aisha M., Founder" },
              ],
              bg: c.surface,
            }),
            B.cta(c, { title: "Let's talk about your goals", button: ["Book a call", "#/"] }),
            B.footer(c, { text: "© Clara Hughes Advisory" }),
          ],
        },
      ]);
    },
  },
  {
    id: "real-estate",
    name: "Real Estate",
    category: "Business",
    description: "Property listings with photos, prices and an agent contact.",
    create: () => {
      const c = realEstate;
      return site(c, "Harbor Homes", [
        {
          name: "Home",
          path: "/",
          body: [
            B.nav(c, "Harbor Homes", [["Buy", "#/"], ["Sell", "#/"], ["Agents", "#/"]], ["List your home", "#/"]),
            B.hero(c, {
              title: "Find the place you'll love coming home to",
              text: "Hand-picked homes in the neighborhoods people actually want to live in.",
              actions: [B.primaryBtn(c, "Browse listings"), B.ghostBtn(c, "Get a valuation")],
              image: "house-hero",
            }),
            B.cards(c, {
              title: "Featured listings",
              items: [
                { image: "house-1", title: "Modern hillside villa", text: "4 bed · 3 bath · 2,800 sq ft", meta: "$1,250,000" },
                { image: "house-2", title: "Downtown loft", text: "2 bed · 2 bath · 1,150 sq ft", meta: "$640,000" },
                { image: "house-3", title: "Family craftsman", text: "3 bed · 2 bath · 1,900 sq ft", meta: "$785,000" },
              ],
            }),
            B.stats(c, { items: [["1,200+", "Homes sold"], ["18", "Years local"], ["4.9★", "Client rating"]], bg: c.surface }),
            B.contact(c, {
              title: "Talk to a local agent",
              lines: ["(555) 019-7781", "hello@harborhomes.com"],
              button: ["Schedule a viewing", "#/"],
            }),
            B.footer(c, { text: "© Harbor Homes Realty" }),
          ],
        },
      ]);
    },
  },
];
