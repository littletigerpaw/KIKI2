# KIKI Platforms — Build Plan

KIKI is one hosted platform for 100,000+ businesses of any kind: clothing and beauty stores,
restaurants, real estate, tours and travel, services. Each business gets its own website built
without code in KIKI Studio, its own domain, its own downloadable app, and the tools its industry
needs, with payments going straight to the business through Stripe Connect.

## The core idea: one core, many modules

We do not build a separate system per industry. We build one shared core and add industries as
modules that each business switches on.

| Layer | Contents | Used by |
| --- | --- | --- |
| Platform core | Accounts, businesses, team roles, domains, subscriptions, payments, security, audit logs | Every business |
| KIKI Studio | Website and app builder, industry templates, publishing | Every business |
| Modules | Products & checkout · Bookings & reservations · Restaurant menu & ordering · Property listings · Memberships · Events | Each business turns on what it needs |

## Multi-tenancy (how 100,000 businesses share one platform safely)

- Every business-owned row carries a `business_id`.
- The API checks that the signed-in user is a member of the business on every request.
- PostgreSQL **row-level security** enforces the same rule inside the database, so even a bug in
  the API cannot return another business's data.
- The app connects as a limited database role (`kiki_app`) that cannot bypass those rules.

## Stack

| Part | Choice |
| --- | --- |
| Back end | Python 3.13, FastAPI, SQLAlchemy 2, Alembic migrations |
| Database | PostgreSQL 17 (local) → Google Cloud SQL (production) |
| Logins | Firebase Authentication (a local "dev" sign-in until Firebase is connected) |
| Web | Next.js + React + TypeScript: merchant dashboard and storefronts |
| Builder | KIKI Studio, carried over from the KIKI Studio project (formerly BStudio) (schema, renderer, editor, templates) |
| Payments | Stripe Connect (merchants get paid) + Stripe Billing (KIKI subscriptions) |
| Apps | Tauri (desktop) and Capacitor (iPhone/Android) |
| Hosting | Vercel (web), Google Cloud Run (API), Cloudflare (domains, security) |

## Milestones

1. ✅ **Platform core**: users, businesses, memberships and roles, modules, sites, domains,
   row-level security, tests that prove businesses can't see each other's data.
2. ✅ **Web app**: Next.js dashboard (sign in, create account, create a business, switch modules,
   team), storefronts served at each business's address, employee login (`/staff`) and
   customer accounts (`/account`) on every store, one store per customer account.
3. ✅ **Products & checkout** (moved ahead of Studio): products, prices, stock, sales and
   discount codes, store pages (shop, product, cart, checkout), orders for owners and customers,
   simple store settings (name, color, homepage text), product options (size, color) with
   stock per combination, photo uploads, order emails (local test inbox), dashboard home
   (today's sales, 7-day chart, low stock, newest customers). Payments run in test mode.
   Also: package tracking, a time clock with timesheets for payroll, and marketing
   (product feeds for Meta/Google/TikTok/Pinterest, ad pixels with cookie consent,
   campaign links with results).
   *Still to do here:* Stripe Connect (needs a Stripe account), a real email service,
   cloud storage for photos, running Meta ads from KIKI (needs Meta app approval).
4. ✅ **Bookings & appointments**: services (appointments with chosen team members, or
   tours/classes with seats), opening hours, closed days, booking rules, free times in the
   business's time zone, no double-booking, booking page on the store, bookings in customer
   accounts with cancel, the team's schedule, emails.
   *Still to do here:* paying online when booking (with Stripe), reminders by email/SMS.
5. **Restaurants & listings**
   - ✅ Restaurants: menu with sections, photos, dietary labels and priced choices; sold-out
     switch; pickup and delivery (fee, minimum, area), ASAP or later, tips; a live kitchen
     board; a live order page for customers; emails; pause orders; table reservations
     (guests per time, biggest party) on the bookings schedule.
   - ✅ Courier delivery: restaurants choose their own drivers or a courier service; KIKI books
     a courier when the kitchen starts (or on request), syncs its status into the order, and
     shows the driver to the customer. Works today with a test courier.
     *Still to do:* connect DoorDash Drive (free developer sandbox) and Uber Direct (via Uber).
   - Delivery apps: orders carry a source (store, Uber Eats, DoorDash) shown on the Kitchen
     board, and the menu downloads as a CSV for signing up.
     *Still to do:* become an Uber Eats and DoorDash integration partner (or go through
     Deliverect/Otter) to sync menus and receive their orders.
   - ✅ Property listings: homes for sale or rent with photos, details, features, open houses,
     virtual tour and listing agent; hidden-address option; search and filters; mortgage
     estimate; showing requests and questions as leads (assigned to the listing agent, private
     notes, statuses); saved homes and requests in customer accounts; emails.
     *Still to do:* MLS/IDX feeds (needs an MLS data agreement), a real map.
5b. **Remaining industry modules**
   - ✅ Tours & trips (new "tours" module, the default for travel businesses): tours with
     itinerary, meeting point, inclusions, difficulty, ages, languages and photos; ticket
     types with prices and optional limits; one-off or repeating departures; seats never
     oversold; individual tickets with check-in codes; ticket pages, cancellation cutoff;
     passenger lists, check-in, cancelling a departure. Built on a shared ticket engine.
   - ✅ Travel agency: partner operators' tours are sold and booked on the agency's own site
     ("Operated by ..."), either instant (seats the operator set aside) or on request (the
     team confirms with the operator, then confirms in KIKI with the operator's confirmation
     number; unanswered requests are declined in time and the customer isn't charged).
     Optional affiliate links (FareHarbor overlay, Viator) remain; commission log; agency
     profile with IATA, IATAN, CLIA and Seller of Travel numbers in the store footer.
   - ✅ Live connections engine: "Live" partner tours show the operator's real times and seats
     (fetched when the page opens, cached at most a minute), re-check and book in the
     operator's system at checkout, show "just sold out" if seats went, fall back to a request
     if the operator is down, and cancel at the operator. Works today with a test operator.
     *Next:* the Bókun adapter once the agency's Bókun account and API keys exist (keys stored
     encrypted); then FareHarbor, Viator, Rezdy and Peek as each approves access. Official
     APIs only, never scraping their websites.
     *Still to do:* live availability and booking inside KIKI via the FareHarbor and Viator
     APIs (needs approval from each program); more platforms (Peek, Rezdy, Bókun).
   - Events & tickets: next, on the same ticket engine.
   - Memberships & subscriptions: after events (real renewals need Stripe Billing).
6. **Custom domains & apps**: connect your own domain (Cloudflare), download your app.
7. **Real logins**: Firebase Authentication with passwords (needs a Firebase project).
8. **Subscriptions & launch**: KIKI plans with Stripe Billing, security testing, beta merchants.
7b. **Finish the newer industries** (before launch; reviewed 2026-12-10). They have starter content
   and share the core tools, but each needs a few tools of its own:
   - **Clubs, bars & venues**: guest lists (sign-ups, promoters' lists, door check-in), a door screen for
     tickets and guest lists, VIP tables / bottle service with minimum spend, venue hire requests.
   - **Spa & wellness**: service add-ons, treatment rooms, couples bookings, health intake per service.
   - **Shared profiles** (pets, vehicles, children, students) on a customer, for pet care, auto, kids and tutoring.
   - **Hotels, B&Bs & rentals**: rooms and units with nightly prices by date, minimum stays, cleaning fees, lodging tax.
   - **Pet care**: price by pet size, vaccination dates, boarding stays.
   - **Auto**: work orders with status updates ("ready for pickup").
   - **Home services**: visits at the customer's address, service area, job photos.
   - **Kids activities**: party packages (headcount, add-ons).
   - **Lessons & tutoring**: term courses, progress notes.
   - **Photography & creative**: client galleries and proofing, contracts.
   - **Tattoo & piercing**: design requests with reference photos, consultation → deposit → session.
8b. **Security & firewall** (before launch; layers, outside in)
   - **Edge firewall (Cloudflare)** in front of the API, dashboards and every store: managed WAF
     rules (SQL injection, XSS, known exploits), DDoS protection, bot fight mode, rate-limiting
     rules, country/IP blocks when needed, HTTPS only. The API (Cloud Run) only accepts traffic
     that comes through Cloudflare/Vercel, so nobody can go around the firewall.
   - **KIKI's own firewall (in the API)**: limits per IP on the endpoints people could abuse
     (checkout, sign-up and contact forms, error reports, sign-in once Firebase is on), a block
     list run from KIKI admin (IPs and ranges, with a reason and an end date), automatic short
     blocks for IPs that keep hitting the limits, and a Security tab showing what was blocked.
     *Later:* shared limits across servers (Redis) when the API runs on more than one machine.
   - ✅ **Advanced protection (Pro and Premium only)**: each store's owner adds their own rules on top
     of KIKI's firewall (block IPs and ranges, block countries or allow only some, strict checkout
     limits against card testing) and sees what was stopped. Every plan keeps KIKI's basic firewall.
     Country rules start working once KIKI runs behind Cloudflare (it tells us the visitor's country).
     *Later:* pass the visitor's IP from the web server so a store's IP rules also cover page views.
   - **Security headers** on the API, dashboards and stores (no framing of the dashboard, no
     content-type sniffing, strict referrer policy, HSTS in production); a Content Security
     Policy once Stripe, ad pixels and Studio scripts are final; CORS locked to KIKI's domains.
   - **Spam protection** on public forms (Cloudflare Turnstile) and email checks on sign-ups.
   - **Accounts**: two-step sign-in for owners and required for KIKI admins (with Firebase);
     sign-in alerts; admin keys rotated regularly.
   - **Code & secrets**: GitHub secret scanning and Dependabot, dependency audits in CI, an
     outside penetration test before launch, then a bug-report address (security.txt).
9. **KIKI Studio** (last, while the Studio itself is being finished): design and publish the
   business's site; industry templates (carried over from the KIKI Studio project (formerly BStudio)).
   - Integrated into every module: each module's store pages become Studio blocks that show
     live data (product grid, menu, booking widget, our team, reserve a table, property grid),
     with industry starter templates per module. Today's pages stay as the defaults.
   - "Designed for you" paid service: the owner sends a design brief, KIKI's designers get
     temporary, recorded access to only that business's Studio, save a draft, and the owner
     reviews and publishes. Charged through Stripe Billing (step 8).

10. **KIKI Payments** (after Studio; added 2026-12-17 at the owner's request): KIKI's own payment
    system for in-store (POS) and online purchases, built like KIKI Studio: as **its own project**
    (its own folder and repository, developed and tested on its own), then integrated into KIKI the way
    Studio is (synced in, behind a clear boundary), replacing the current payment setup step by step.
    - **Until KIKI Payments is finished, nothing changes in today's payments**: Stripe Connect direct
      charges, the Register / POS, deposits, gift cards, Payables and payouts all stay exactly as they are.
    - Scope to plan: card-present payments in store (readers, Tap to Pay), online checkout, refunds,
      disputes, payouts to businesses, fees, receipts, reporting, and the dashboard screens for all of it.
    - Decide before building (these shape the whole project): which processor / acquiring bank KIKI
      Payments runs on (owning payments still means partnering with one), whether KIKI becomes a payment
      facilitator (PayFac: underwriting, KYC, risk and chargeback liability), PCI DSS scope (card data
      tokenized by the processor so KIKI never stores card numbers), and money-transmission licensing for
      holding or moving businesses' money.
    - Integration: one payments interface inside KIKI, so modules (shop, bookings, tickets, Register,
      invoices…) call KIKI Payments instead of Stripe directly; switch businesses over gradually with
      Stripe kept as the fallback until KIKI Payments is proven.

KIKI Coin is a separate project and is not part of this repository.
