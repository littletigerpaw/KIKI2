/**
 * Nine more websites for kinds of business the first twenty don't cover: a florist, a bakery, a dental clinic, a law
 * firm, a wedding planner, a church, a musician, a cleaning company and a personal trainer. Each uses the newer
 * blocks (steps, numbers, checklists, testimonials with stars, photo walls, opening hours, questions and answers).
 */
import { FONT_OPTIONS, FONTS, type DesignDocument } from "@kiki-studio/schema";
import * as B from "./blocks";
import type { Palette } from "./blocks";
import { site, type Template } from "./site";

const web = (name: string) => FONT_OPTIONS.find((f) => f.label === name)!.value;
const pic = (seed: string, w = 1200, h = 800) => `https://picsum.photos/seed/${seed}/${w}/${h}`;
/** Photos in different shapes, for masonry walls. */
const wall = (seed: string, n: number) => Array.from({ length: n }, (_, i) => pic(`${seed}-${i + 1}`, 1000, [800, 1250, 1000, 1150, 760, 1300][i % 6]));
/** A site with its own headings font. */
const withHeadings = (doc: DesignDocument, font: string): DesignDocument => ({ ...doc, theme: { ...doc.theme, headingFont: web(font) } });
const year = new Date().getFullYear();

const florist: Palette = { primary: "#be185d", onPrimary: "#ffffff", bg: "#fffafa", surface: "#fbeef1", text: "#3b1d28", muted: "#7a5a65", font: web("Lato"), radius: 18 };
const bakery: Palette = { primary: "#b45309", onPrimary: "#ffffff", bg: "#fffaf2", surface: "#f8ead6", text: "#3a2412", muted: "#76604b", font: web("Nunito"), radius: 16 };
const dental: Palette = { primary: "#0e7490", onPrimary: "#ffffff", bg: "#ffffff", surface: "#eef7fa", text: "#0f2a36", muted: "#55707c", font: web("Open Sans"), radius: 14 };
const law: Palette = { primary: "#1e3a5f", onPrimary: "#ffffff", bg: "#fbfaf7", surface: "#efece5", text: "#1b2230", muted: "#5d6472", font: FONTS.palatino, radius: 2 };
const planner: Palette = { primary: "#875841", onPrimary: "#ffffff", bg: "#fdfaf6", surface: "#f4ece4", text: "#33261f", muted: "#76665c", font: web("Raleway"), radius: 6 };
const church: Palette = { primary: "#4338ca", onPrimary: "#ffffff", bg: "#ffffff", surface: "#f3f4fb", text: "#161a33", muted: "#5d6280", font: web("Work Sans"), radius: 12 };
const musician: Palette = { primary: "#e11d48", onPrimary: "#ffffff", bg: "#09090b", surface: "#151518", text: "#f4f4f5", muted: "#a1a1aa", font: web("Work Sans"), radius: 4 };
const cleaning: Palette = { primary: "#0284c7", onPrimary: "#ffffff", bg: "#f7fbfe", surface: "#e5f2fa", text: "#0c2537", muted: "#4f6b7e", font: web("Rubik"), radius: 16 };
const trainer: Palette = { primary: "#ea580c", onPrimary: "#ffffff", bg: "#0c0c0e", surface: "#18181b", text: "#fafafa", muted: "#a1a1aa", font: web("Inter"), radius: 10 };

export const moreTemplates: Template[] = [
  {
    id: "florist",
    name: "Florist",
    category: "Shop",
    description: "Seasonal bouquets, a photo wall, how ordering works and opening hours.",
    create: () => {
      const c = florist;
      const nav = B.nav(c, "Petal & Stem", [["Home", "#/"], ["Weddings", "#/weddings"], ["Contact", "#/contact"]], ["Order flowers", "#/contact"], { variant: "centered" });
      const footer = B.footer(c, { text: `© ${year} Petal & Stem`, links: [["Weddings", "#/weddings"], ["Contact", "#/contact"]], bg: c.surface });
      return withHeadings(site(c, "Petal & Stem", [
        { name: "Home", path: "/", body: [
          nav,
          B.hero(c, { layout: "split", eyebrow: "Fresh flowers · Same-day delivery", title: "Flowers that say it for you", text: "Hand-tied bouquets made fresh every morning, delivered across town.", actions: [B.primaryBtn(c, "Order flowers", "#/contact"), B.ghostBtn(c, "Wedding flowers", "#/weddings")], image: "florist-hero" }),
          B.ticker(c, { items: ["Same-day delivery before 2pm", "Wedding & event flowers", "Weekly flower subscriptions", "Gift cards available"] }),
          B.photoWall(c, { title: "This week's bouquets", subtitle: "Every arrangement is one of a kind.", images: wall("florist", 8), bg: c.surface }),
          B.steps(c, { title: "How ordering works", items: [["Choose a bouquet", "Pick a size and a color mood, or leave it to us."], ["Add a note", "We hand-write your message on a card."], ["We deliver", "Same day if you order before 2pm."]] }),
          B.reviewCards(c, { title: "Kind words", items: [["The most beautiful bouquet I've ever received.", "Hannah L.", "Birthday flowers"], ["They made my mum's whole week.", "Marcus D.", "Mother's Day"], ["Fresh, generous and on time, every time.", "Priya S.", "Weekly subscriber"]], bg: c.surface }),
          B.hours(c, {}),
          footer,
        ] },
        { name: "Weddings", path: "/weddings", body: [
          nav,
          B.textBlock(c, { eyebrow: "Weddings & events", title: "Flowers for your big day", paragraphs: ["From the bouquet to the last table centerpiece, we design flowers that feel like you.", "Book a free consultation and bring your ideas, colors and photos."] }),
          B.checklist(c, { title: "What's included", items: ["Free first consultation", "Bridal bouquet and buttonholes", "Ceremony and table flowers", "Setup and pack-down on the day", "A mock-up before the wedding", "Flowers that last for photos"], bg: c.surface }),
          B.photoWall(c, { title: "Recent weddings", images: wall("florist-wedding", 6) }),
          B.cta(c, { title: "Let's plan your flowers", button: ["Book a consultation", "#/contact"] }),
          footer,
        ] },
        { name: "Contact", path: "/contact", body: [nav, B.contact(c, { title: "Visit or order", text: "Call, email or pop into the shop.", lines: ["12 Blossom Lane, Your City", "(555) 201-3344", "hello@petalandstem.com"] }), B.hours(c, { bg: c.surface }), footer] },
      ]), "Cormorant Garamond");
    },
  },
  {
    id: "bakery",
    name: "Bakery",
    category: "Food & Drink",
    description: "Fresh bakes, today's menu with prices, opening hours and custom cakes.",
    create: () => {
      const c = bakery;
      const nav = B.nav(c, "Golden Crust", [["Home", "#/"], ["Cakes", "#/cakes"]], ["Order ahead", "#/cakes"], { variant: "pill" });
      const footer = B.footer(c, { text: `© ${year} Golden Crust Bakery`, links: [["Cakes", "#/cakes"]], bg: c.surface });
      return withHeadings(site(c, "Golden Crust", [
        { name: "Home", path: "/", body: [
          nav,
          B.hero(c, { eyebrow: "Baked fresh at 5am", title: "Warm bread. Flaky pastries. Happy mornings.", text: "A neighborhood bakery making everything by hand, every day.", actions: [B.primaryBtn(c, "See today's bakes", "#/"), B.ghostBtn(c, "Custom cakes", "#/cakes")], image: "bakery-hero" }),
          B.list(c, { title: "Today's counter", groups: [
            { name: "Bread", rows: [{ title: "Country sourdough", text: "48-hour ferment, crackly crust", right: "$8" }, { title: "Seeded rye", text: "Dense, nutty, keeps for days", right: "$7" }] },
            { name: "Pastries", rows: [{ title: "Butter croissant", text: "Layered and laminated by hand", right: "$4" }, { title: "Cinnamon bun", text: "Cardamom sugar, soft middle", right: "$4.50" }] },
          ] }),
          B.photoWall(c, { title: "Fresh out of the oven", images: wall("bakery", 6), bg: c.surface }),
          B.stats(c, { items: [["5am", "Ovens on"], ["40+", "Things baked daily"], ["4.9★", "Neighbor rating"]] }),
          B.reviewCards(c, { title: "Our regulars say", items: [["The sourdough is worth the early alarm.", "Tom B.", "Saturday regular"], ["Best croissant outside Paris. I mean it.", "Elena R.", "Morning commuter"], ["They made our wedding cake and it was perfect.", "Jo & Sam", "Custom cake"]], bg: c.surface }),
          B.hours(c, { rows: [["Monday", "Closed"], ["Tuesday – Friday", "6:30 – 15:00"], ["Saturday", "7:00 – 15:00"], ["Sunday", "7:00 – 13:00"]] }),
          footer,
        ] },
        { name: "Cakes", path: "/cakes", body: [
          nav,
          B.textBlock(c, { eyebrow: "Custom cakes", title: "Cakes for every celebration", paragraphs: ["Birthdays, weddings, or just because. Tell us the flavor and the feeling, and we'll bake it."] }),
          B.steps(c, { title: "How to order", items: [["Tell us about it", "Date, size, flavor and any ideas."], ["We sketch it", "You'll get a drawing and a price within a day."], ["Pick it up", "Fresh on the morning of your day."]], bg: c.surface }),
          B.faqs(c, { items: [["How far ahead should I order?", "At least a week for custom cakes, two to three months for weddings."], ["Can you do gluten-free or vegan?", "Yes, most of our cakes can be made either way."], ["Do you deliver?", "Wedding cakes, yes. Other cakes are ready for pickup."]] }),
          B.cta(c, { title: "Start your cake order", button: ["Email us", "mailto:hello@goldencrust.com"] }),
          footer,
        ] },
      ]), "Fraunces");
    },
  },
  {
    id: "dental",
    name: "Dental Clinic",
    category: "Business",
    description: "A calm, trustworthy clinic: treatments, first-visit steps, numbers, reviews and questions.",
    create: () => {
      const c = dental;
      const nav = B.nav(c, "Brightside Dental", [["Treatments", "#/"], ["About", "#/about"], ["Contact", "#/contact"]], ["Book a visit", "#/contact"], { variant: "classic", sticky: true });
      const footer = B.footer(c, { text: `© ${year} Brightside Dental`, links: [["About", "#/about"], ["Contact", "#/contact"]], bg: c.surface });
      return withHeadings(site(c, "Brightside Dental", [
        { name: "Home", path: "/", body: [
          nav,
          B.hero(c, { layout: "split", eyebrow: "Gentle care for the whole family", title: "A dentist you'll actually look forward to", text: "Check-ups, cleaning, whitening and emergency appointments, with no lectures.", actions: [B.primaryBtn(c, "Book a visit", "#/contact"), B.ghostBtn(c, "Our treatments", "#/")], image: "dental-hero" }),
          B.features(c, { title: "Treatments", items: [{ icon: "✦", title: "Check-ups & cleaning", text: "Twice a year keeps problems away." }, { icon: "☼", title: "Whitening", text: "Safe, gentle and noticeably brighter." }, { icon: "⚡", title: "Emergencies", text: "Same-day appointments for toothache." }], bg: c.surface }),
          B.steps(c, { title: "Your first visit", items: [["Book online", "Choose a time that suits you."], ["Meet your dentist", "A relaxed check-up and a chat about your goals."], ["Your plan", "Clear prices before any treatment."]] }),
          B.stats(c, { items: [["15", "Years caring for smiles"], ["8,000+", "Patients"], ["4.9★", "Patient rating"]], bg: c.surface }),
          B.reviewCards(c, { title: "What patients say", items: [["I used to dread the dentist. Not anymore.", "Chris P.", "Patient since 2020"], ["Gentle, quick and they explain everything.", "Aisha K.", "Family patient"], ["Fit me in the same day with a broken tooth.", "Mark T.", "Emergency visit"]] }),
          B.faqs(c, { items: [["Do you take new patients?", "Yes, we welcome new patients of every age."], ["Do you offer payment plans?", "Yes, larger treatments can be spread over monthly payments."], ["What if I'm nervous?", "Tell us. We'll go at your pace and explain every step."]], bg: c.surface }),
          B.cta(c, { title: "Ready for a brighter smile?", button: ["Book a visit", "#/contact"] }),
          footer,
        ] },
        { name: "About", path: "/about", body: [nav, B.split(c, { eyebrow: "About us", title: "A small team that listens", text: "We're a family practice focused on gentle, honest care. No upselling, just healthy smiles.", image: pic("dental-team") }), B.logos(c, { label: "Members of", names: ["Dental Association", "Smile Society", "Family Health Network"] }), footer] },
        { name: "Contact", path: "/contact", body: [nav, B.contact(c, { title: "Book a visit", text: "Call us or send a message and we'll find a time.", lines: ["40 Harbor Street, Your City", "(555) 330-7788", "hello@brightsidedental.com"] }), B.hours(c, { rows: [["Monday – Thursday", "8:00 – 18:00"], ["Friday", "8:00 – 14:00"], ["Saturday", "9:00 – 13:00"], ["Sunday", "Closed"]], bg: c.surface }), footer] },
      ]), "Manrope");
    },
  },
  {
    id: "law-firm",
    name: "Law Firm",
    category: "Business",
    description: "Serious and clear: practice areas, how a case works, results in numbers and a free consultation.",
    create: () => {
      const c = law;
      const nav = B.nav(c, "Hale & Morgan", [["Practice areas", "#/"], ["Our team", "#/team"], ["Contact", "#/contact"]], ["Free consultation", "#/contact"], { variant: "classic" });
      const footer = B.footer(c, { text: `© ${year} Hale & Morgan LLP. This website is not legal advice.`, links: [["Contact", "#/contact"]], bg: c.surface });
      return withHeadings(site(c, "Hale & Morgan", [
        { name: "Home", path: "/", body: [
          nav,
          B.hero(c, { eyebrow: "Family · Property · Business law", title: "Clear advice when it matters most", text: "Straight answers, fixed fees where we can, and a lawyer who returns your calls.", actions: [B.primaryBtn(c, "Free consultation", "#/contact")] }),
          B.logos(c, { label: "Recognized by", names: ["Legal 500", "Best Lawyers", "City Bar Association", "Chambers"] }),
          B.cards(c, { title: "Practice areas", items: [{ image: "law-family", title: "Family law", text: "Divorce, custody and agreements, handled with care." }, { image: "law-property", title: "Property", text: "Buying, selling and disputes over homes and land." }, { image: "law-business", title: "Business", text: "Contracts, partnerships and protecting what you built." }], bg: c.surface }),
          B.steps(c, { title: "How we work", items: [["Free first call", "Tell us what's happening. No cost, no pressure."], ["A clear plan", "Your options in plain words, and what each will cost."], ["We act for you", "Regular updates until it's resolved."]] }),
          B.stats(c, { items: [["30+", "Years of practice"], ["2,400", "Cases resolved"], ["94%", "Settled out of court"]], bg: c.surface }),
          B.bigQuote(c, { quote: "They explained everything simply and got us a better result than we hoped for.", name: "R. Alvarez", role: "Property dispute, 2025" }),
          footer,
        ] },
        { name: "Our team", path: "/team", body: [nav, B.split(c, { eyebrow: "Partners", title: "Eleanor Hale & David Morgan", text: "Between them, more than thirty years helping families and businesses through the hardest moments.", image: pic("law-partners") }), B.steps(c, { title: "Our story", timeline: true, items: [["Founded the firm", "Two lawyers, one small office.", "1994"], ["Opened business law", "Helping local companies grow.", "2008"], ["Still independent", "Twelve lawyers, the same values.", "Today"]], bg: c.surface }), footer] },
        { name: "Contact", path: "/contact", body: [nav, B.contact(c, { title: "Book a free consultation", text: "Everything you tell us is confidential.", lines: ["200 Court Street, Suite 4, Your City", "(555) 410-9000", "office@halemorgan.law"] }), footer] },
      ]), "Libre Baskerville");
    },
  },
  {
    id: "wedding-planner",
    name: "Wedding Planner",
    category: "Events",
    description: "Romantic and calm: packages as checklists, the planning timeline, a photo wall and love notes.",
    create: () => {
      const c = planner;
      const nav = B.nav(c, "Ever After Events", [["Home", "#/"], ["Packages", "#/packages"], ["Contact", "#/contact"]], ["Start planning", "#/contact"], { variant: "centered" });
      const footer = B.footer(c, { text: `© ${year} Ever After Events`, links: [["Packages", "#/packages"], ["Contact", "#/contact"]], bg: c.surface });
      return withHeadings(site(c, "Ever After Events", [
        { name: "Home", path: "/", body: [
          nav,
          B.hero(c, { eyebrow: "Weddings · Elopements · Celebrations", title: "You enjoy the day. We'll handle everything else.", text: "Full planning, partial planning or just the day itself, with calm, detail and heart.", actions: [B.primaryBtn(c, "Start planning", "#/contact")], image: "wedding-planner-hero" }),
          B.photoWall(c, { title: "Recent celebrations", images: wall("wedding-planner", 9), bg: c.surface }),
          B.steps(c, { title: "Planning with us", timeline: true, items: [["Say hello", "A relaxed call about your plans and your budget.", "12 months to go"], ["Design your day", "Venue, suppliers, colors and the little touches.", "9 months to go"], ["Final details", "Timeline, seating and rehearsal.", "1 month to go"], ["Your wedding day", "We run the day; you don't lift a finger.", "The big day"]] }),
          B.reviewCards(c, { title: "Love notes", items: [["We didn't worry about a thing all day.", "Mia & Jordan", "Married 2025"], ["Every detail was exactly what we imagined.", "Sophie & Ben", "Garden wedding"], ["Calm, kind and incredibly organized.", "Leah & Omar", "City elopement"]], bg: c.surface }),
          B.cta(c, { title: "Let's plan something beautiful", button: ["Start planning", "#/contact"] }),
          footer,
        ] },
        { name: "Packages", path: "/packages", body: [nav, B.pricing(c, { title: "Packages", subtitle: "Every package can be tailored to you.", tiers: [{ name: "On the day", price: "$1,800", features: ["Final month of planning", "Timeline and supplier checks", "Ten hours on the day"] }, { name: "Partial planning", price: "$4,500", featured: true, features: ["Six months of planning", "Supplier recommendations", "Design and styling", "Full day coordination"] }, { name: "Full planning", price: "$8,500", features: ["Unlimited planning", "Venue search", "Budget management", "Two coordinators on the day"] }] }), B.faqs(c, { items: [["Do you travel?", "Yes, for destination weddings travel is added at cost."], ["How far ahead should we book?", "Twelve to eighteen months is ideal, but get in touch whatever your date."]], bg: c.surface }), footer] },
        { name: "Contact", path: "/contact", body: [nav, B.contact(c, { title: "Tell us about your day", text: "We reply within one working day.", lines: ["hello@everafterevents.com", "(555) 600-1212"] }), footer] },
      ]), "Cormorant Garamond");
    },
  },
  {
    id: "church",
    name: "Church & Community",
    category: "Events",
    description: "Welcoming: service times, what to expect on a first visit, groups and ways to get involved.",
    create: () => {
      const c = church;
      const nav = B.nav(c, "Riverside Community Church", [["Home", "#/"], ["Groups", "#/groups"], ["Visit", "#/visit"]], ["Plan a visit", "#/visit"], { variant: "classic" });
      const footer = B.footer(c, { text: `© ${year} Riverside Community Church`, links: [["Groups", "#/groups"], ["Visit", "#/visit"]], bg: c.surface });
      return withHeadings(site(c, "Riverside Community Church", [
        { name: "Home", path: "/", body: [
          nav,
          B.hero(c, { eyebrow: "Everyone welcome", title: "A place to belong", text: "Sundays at 9:30 and 11:00, with kids' groups, coffee and a warm hello.", actions: [B.primaryBtn(c, "Plan a visit", "#/visit"), B.ghostBtn(c, "Groups", "#/groups")], image: "church-hero" }),
          B.hours(c, { title: "Service times", rows: [["Sunday", "9:30 & 11:00"], ["Wednesday", "19:00 (midweek gathering)"], ["Friday", "18:00 (youth night)"]], bg: c.surface }),
          B.steps(c, { title: "Your first visit", items: [["Come as you are", "No dress code, no expectations."], ["Grab a coffee", "Our welcome team will say hello."], ["Kids are cared for", "Safe, fun groups for every age."]] }),
          B.stats(c, { items: [["1952", "Serving our town since"], ["25", "Community groups"], ["600", "Meals served each month"]], bg: c.surface }),
          B.bigQuote(c, { quote: "We came for one Sunday and found a family.", name: "The Okafor family", role: "Members since 2021" }),
          footer,
        ] },
        { name: "Groups", path: "/groups", body: [nav, B.checklist(c, { title: "Find your group", items: ["Kids (ages 3–11)", "Youth (ages 12–18)", "Young adults", "Parents & toddlers", "Community meals", "Choir and music team", "Prayer group", "Volunteers"], columns: 2 }), B.cta(c, { title: "Not sure where to start?", text: "Ask us. We'd love to help you find your people.", button: ["Get in touch", "#/visit"] }), footer] },
        { name: "Visit", path: "/visit", body: [nav, B.contact(c, { title: "Plan your visit", text: "Free parking behind the building. Step-free entrance.", lines: ["8 River Road, Your City", "(555) 222-0400", "hello@riversidechurch.org"] }), B.faqs(c, { items: [["What should I wear?", "Whatever you're comfortable in."], ["Is there something for kids?", "Yes, every Sunday for ages 0–11."], ["How long is a service?", "About an hour and fifteen minutes."]], bg: c.surface }), footer] },
      ]), "Merriweather");
    },
  },
  {
    id: "musician",
    name: "Musician & Band",
    category: "Portfolio",
    description: "Dark and loud: a scrolling banner, tour dates, a photo wall and a booking page.",
    create: () => {
      const c = musician;
      const nav = B.nav(c, "Nova Hart", [["Music", "#/"], ["Tour", "#/tour"], ["Booking", "#/booking"]], ["Tickets", "#/tour"], { variant: "bold" });
      const footer = B.footer(c, { text: `© ${year} Nova Hart`, links: [["Tour", "#/tour"], ["Booking", "#/booking"]], bg: c.surface });
      return withHeadings(site(c, "Nova Hart", [
        { name: "Music", path: "/", body: [
          nav,
          B.hero(c, { eyebrow: "New album out now", title: "MIDNIGHT IN COLOR", text: "Ten new songs, recorded live in one room. Listen everywhere.", actions: [B.primaryBtn(c, "Listen now", "#/"), B.ghostBtn(c, "Tour dates", "#/tour")], image: "musician-hero" }),
          B.ticker(c, { items: ["New album out now", "World tour 2027", "Tickets on sale", "Signed vinyl in the shop"] }),
          B.photoWall(c, { title: "On the road", images: wall("musician", 9), columns: 3, bg: c.surface }),
          B.stats(c, { items: [["12M", "Streams"], ["48", "Shows this year"], ["3", "Albums"]] }),
          B.bigQuote(c, { quote: "A voice that stops you in your tracks.", name: "The Weekly Sound", role: "Album review", bg: c.surface }),
          footer,
        ] },
        { name: "Tour", path: "/tour", body: [nav, B.list(c, { title: "Tour dates", groups: [{ rows: [{ left: "Mar 14", title: "The Roundhouse", text: "London", right: "Tickets" }, { left: "Mar 18", title: "Paradiso", text: "Amsterdam", right: "Tickets" }, { left: "Mar 22", title: "Le Trianon", text: "Paris", right: "Sold out" }, { left: "Apr 02", title: "Terminal 5", text: "New York", right: "Tickets" }] }] }), footer] },
        { name: "Booking", path: "/booking", body: [nav, B.contact(c, { title: "Booking & press", text: "For shows, festivals and interviews.", lines: ["booking@novahart.com", "press@novahart.com"] }), footer] },
      ]), "Bebas Neue");
    },
  },
  {
    id: "cleaning",
    name: "Cleaning Company",
    category: "Business",
    description: "Fresh and trustworthy: services, what's included, how booking works, prices and reviews.",
    create: () => {
      const c = cleaning;
      const nav = B.nav(c, "Sparkle & Co", [["Services", "#/"], ["Prices", "#/prices"]], ["Get a quote", "#/prices"], { variant: "pill" });
      const footer = B.footer(c, { text: `© ${year} Sparkle & Co Cleaning`, links: [["Prices", "#/prices"]], bg: c.surface });
      return withHeadings(site(c, "Sparkle & Co", [
        { name: "Home", path: "/", body: [
          nav,
          B.hero(c, { layout: "split", eyebrow: "Homes · Offices · End of tenancy", title: "Come home to clean", text: "Friendly, vetted cleaners who bring everything, and a 100% happiness guarantee.", actions: [B.primaryBtn(c, "Get a quote", "#/prices")], image: "cleaning-hero" }),
          B.ticker(c, { items: ["Vetted & insured cleaners", "Eco-friendly products", "Weekly, fortnightly or one-off", "100% happiness guarantee"] }),
          B.checklist(c, { title: "Every clean includes", items: ["Kitchen surfaces and appliances", "Bathrooms scrubbed and shined", "Floors vacuumed and mopped", "Dusting, top to bottom", "Beds made, bins emptied", "Our own supplies and equipment"], bg: c.surface }),
          B.steps(c, { title: "Booking is easy", items: [["Get a quote", "Tell us the size of your home. It takes a minute."], ["Pick a time", "Weekly, fortnightly or one-off."], ["Relax", "Your cleaner arrives on time, every time."]] }),
          B.stats(c, { items: [["12,000+", "Cleans done"], ["98%", "Happy customers"], ["4.9★", "Average rating"]], bg: c.surface }),
          B.reviewCards(c, { title: "Happy homes", items: [["Spotless every single week.", "Laura G.", "Weekly clean"], ["Saved my deposit on moving day.", "Dev P.", "End of tenancy"], ["Reliable, friendly and thorough.", "Fiona M.", "Office clean"]] }),
          footer,
        ] },
        { name: "Prices", path: "/prices", body: [nav, B.pricing(c, { title: "Simple prices", subtitle: "No contracts. Cancel any time.", tiers: [{ name: "One-off", price: "$120", period: "per visit", features: ["Up to 4 hours", "All supplies included"] }, { name: "Weekly", price: "$90", period: "per visit", featured: true, features: ["Same cleaner each week", "All supplies included", "Free oven clean every 3 months"] }, { name: "Move out", price: "$280", period: "per home", features: ["Deep clean, top to bottom", "Deposit-back guarantee"] }] }), B.faqs(c, { items: [["Do I need to be home?", "No, many customers leave a key or a code."], ["Are your cleaners insured?", "Yes, fully insured and background-checked."], ["What if I'm not happy?", "Tell us within 24 hours and we'll come back for free."]], bg: c.surface }), footer] },
      ]), "Outfit");
    },
  },
  {
    id: "personal-trainer",
    name: "Personal Trainer",
    category: "Business",
    description: "Energetic and dark: results in numbers, how coaching works, transformations and packages.",
    create: () => {
      const c = trainer;
      const nav = B.nav(c, "Coach Riley", [["Home", "#/"], ["Packages", "#/packages"]], ["Book a free session", "#/packages"], { variant: "bold" });
      const footer = B.footer(c, { text: `© ${year} Coach Riley`, links: [["Packages", "#/packages"]], bg: c.surface });
      return withHeadings(site(c, "Coach Riley", [
        { name: "Home", path: "/", body: [
          nav,
          B.hero(c, { layout: "split", eyebrow: "1-to-1 · Small groups · Online", title: "STRONGER THAN LAST MONTH", text: "Personal training that fits your life, with a plan you'll actually stick to.", actions: [B.primaryBtn(c, "Book a free session", "#/packages")], image: "trainer-hero" }),
          B.ticker(c, { items: ["First session free", "Nutrition plans included", "Train in person or online", "No contracts"] }),
          B.stats(c, { items: [["350+", "Clients coached"], ["10 yrs", "Coaching"], ["4.9★", "Client rating"]], bg: c.surface }),
          B.steps(c, { title: "How coaching works", items: [["Free first session", "We talk goals and test where you're at."], ["Your plan", "Training and food that fit your week."], ["Check-ins", "Weekly progress and changes as you improve."]] }),
          B.photoWall(c, { title: "Real results", images: wall("trainer", 6), bg: c.surface }),
          B.reviewCards(c, { title: "Clients say", items: [["Down 12 kilos and stronger than ever.", "Ana P.", "6 months"], ["The first trainer who made it fun.", "Jake W.", "Small group"], ["Online coaching that actually works.", "Nina S.", "Online client"]] }),
          footer,
        ] },
        { name: "Packages", path: "/packages", body: [nav, B.pricing(c, { title: "Packages", tiers: [{ name: "Online", price: "$99", period: "a month", features: ["Your own plan in an app", "Weekly check-in", "Nutrition guide"] }, { name: "1-to-1", price: "$60", period: "a session", featured: true, features: ["In person, at the gym or at home", "Plan and nutrition included", "Free first session"] }, { name: "Small group", price: "$25", period: "a session", features: ["Up to 4 people", "Train with friends"] }] }), B.faqs(c, { items: [["I'm a complete beginner. Is that OK?", "Absolutely. Most of my clients started from zero."], ["Where do we train?", "At my studio, at your home, or online."]], bg: c.surface }), footer] },
      ]), "Anton");
    },
  },
];
