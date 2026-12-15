// The shapes the KIKI API returns (see backend/app/schemas.py).

export type Role = "owner" | "admin" | "staff" | "bookkeeper"; // bookkeepers only see the books

export interface MyBusiness {
  id: string;
  name: string;
  slug: string;
  industry: string;
  plan: string;
  status: string;
  created_at: string;
  role: Role;
  address: string;
}

export interface Me {
  id: string;
  email: string;
  display_name: string | null;
  businesses: MyBusiness[];
  kiki_admin?: boolean; // can open the KIKI platform admin
  kiki_role?: "super" | "support" | "designer" | "viewer" | null;
}

export interface ModuleState {
  module: string;
  label: string;
  enabled: boolean;
}

export interface Domain {
  hostname: string;
  kind: string;
  verified: boolean;
  is_primary: boolean;
}

export type Workspace = "online" | "in_store";

export interface BusinessDetail extends Omit<MyBusiness, "address"> {
  timezone: string;
  workspace: Workspace | "both"; // where this person works (owners and admins: both)
  in_store: boolean; // the plan includes the In store workspace (Pro and Premium)
  suspended_reason?: string | null; // KIKI paused the store (status "suspended")
  support_until?: string | null; // a KIKI admin's read-only support view, until then
  modules: ModuleState[];
  domains: Domain[];
}

export interface Catalog {
  industries: Record<string, string>;
  modules: Record<string, string>;
  fitness_styles?: Record<string, string>;
  styles?: Record<string, Record<string, string>>; // industry -> style -> label
  starter_notes?: Record<string, string>; // what each industry's starter template includes
}

export interface Site {
  id: string;
  name: string;
  design: Design;
  published_at: string | null;
  updated_at: string;
  has_changes?: boolean; // the working copy isn't live yet
}

export interface PublicSite {
  business_name: string;
  hostname: string;
  design: Design;
  published_at: string;
  /** Password-protected pages still locked for this visitor (sent without their blocks). */
  locked?: string[];
}

// KIKI Studio document (the full format arrives with KIKI Studio in milestone 3).
export interface DesignNode {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  style?: Record<string, unknown>;
  children?: string[];
}

export interface Design {
  version: number;
  name?: string;
  theme?: { primaryColor?: string; fontFamily?: string };
  pages: { id: string; name: string; path: string; rootId: string; seo?: { title?: string; description?: string; image?: string; noindex?: boolean }; lock?: { hint?: string } }[];
  nodes: Record<string, DesignNode>;
  /** KIKI Studio languages: the main one and more, served at /<code>/… */
  languages?: { main: string; others: string[] };
  translations?: Record<string, { nodes?: Record<string, Record<string, string>>; pages?: Record<string, { name?: string; title?: string; description?: string }> }>;
}

export interface Member {
  user_id: string;
  email: string;
  display_name: string | null;
  role: Role;
  workspace?: Workspace | "both";
  joined_at: string;
  pay_rate_cents: number | null; // hourly; only sent to owners and admins
  commission_percent?: number | null; // on their services; only sent to owners and admins
}

export interface Customer {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

export interface PublicBusiness {
  id: string;
  name: string;
  industry: string;
  description: string; // one line about the business (search results, link previews)
  google_verification?: string | null; // Search Console's code (meta tag on the store)
  bing_verification?: string | null;
  hostname: string;
  primary_color: string;
  sells_online: boolean;
  takes_bookings: boolean;
  takes_orders: boolean;
  takes_reservations: boolean;
  has_listings: boolean;
  has_tours: boolean;
  has_events: boolean;
  has_memberships: boolean;
  has_gift_cards: boolean;
  has_packs: boolean;
  has_waitlist: boolean;
  has_schedule: boolean;
  has_reviews: boolean;
  has_invoices: boolean;
  has_waivers: boolean;
  has_rentals: boolean;
  has_loyalty?: boolean;
  has_galleries?: boolean;
  takes_design_requests?: boolean;
  app_icon?: string | null; // the installed app's icon (designed in the dashboard)
  app_name?: string | null; // the short name under it
  play_url?: string | null; // its app in Google Play, once live
  app_store_url?: string | null; // its app in the App Store, once live
  tax_rate: number;
  tax_label: string;
  tax_on: string[];
  credentials: string[];
  timezone: string;
  hours: { weekday: number; opens: string; closes: string }[]; // shared opening hours ("09:00")
  closures: { day: string; reason: string | null }[]; // closed days in the next 60 days
  own_hours: { label: string; hours: { weekday: number; opens: string; closes: string }[] }[];
  contact: {
    logo_url: string | null; phone: string | null; email: string | null; socials: Record<string, string>;
    address: { line1: string; line2?: string | null; city: string; region?: string | null; postal_code: string; country: string } | null;
  };
  meta_pixel_id: string | null;
  google_tag_id: string | null;
  tiktok_pixel_id: string | null;
}

export interface ProductOption {
  name: string;
  values: string[];
}

export interface Variant {
  id?: string;
  values: string[];
  price_cents: number | null;
  stock: number | null;
  sku?: string | null;
  barcode?: string | null;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  images: string[];
  category: string | null;
  stock: number | null;
  sku?: string | null;
  barcode?: string | null;
  sell_online?: boolean;
  sell_in_store?: boolean;
  taxable?: boolean;
  status: "active" | "draft";
  options: ProductOption[];
  variants: Variant[];
  created_at: string;
  updated_at: string;
  waiting?: number; // shoppers waiting for it to be back in stock
}

export interface PublicVariant {
  id: string;
  values: string[];
  price_cents: number;
  sale_price_cents: number | null;
  in_stock: boolean;
}

export interface PublicProduct {
  id: string;
  name: string;
  description: string;
  images: string[];
  image_url: string | null;
  category: string | null;
  price_cents: number;
  sale_price_cents: number | null;
  sale_name: string | null;
  price_varies: boolean;
  in_stock: boolean;
  options: ProductOption[];
  variants: PublicVariant[];
}

export interface Sale {
  id: string;
  name: string;
  percent_off: number;
  code: string | null;
  product_ids: string[] | null;
  applies_to: ("products" | "bookings" | "tickets" | "rentals")[]; // what the code works on
  starts_at: string | null;
  ends_at: string | null;
  active: boolean;
  created_at: string;
}

export interface QuoteLine {
  product_id: string;
  variant_id: string | null;
  variant_label: string | null;
  name: string;
  image_url: string | null;
  original_price_cents: number;
  unit_price_cents: number;
  quantity: number;
  line_total_cents: number;
}

export interface Quote {
  lines: QuoteLine[];
  subtotal_cents: number;
  discount_cents: number;
  discount_code: string | null;
  tax_cents?: number;
  tax_label?: string;
  code_error: string | null;
  shipping_cents?: number;
  delivery_options?: { kind: "ship" | "pickup"; label: string; cents: number }[];
  pickup_note?: string;
  total_cents: number;
  problems: string[];
}

export interface Address {
  line1: string;
  line2?: string | null;
  city: string;
  region?: string | null;
  postal_code: string;
  country: string;
}

export type Carrier = "usps" | "ups" | "fedex" | "dhl" | "other";

export interface Order {
  id: string;
  number: number;
  status: "pending" | "paid" | "fulfilled" | "delivered" | "cancelled"; // fulfilled = shipped
  carrier: Carrier | null;
  carrier_name: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  email: string;
  name: string;
  shipping_address: Address;
  subtotal_cents: number;
  discount_cents: number;
  delivery?: "ship" | "pickup";
  shipping_cents?: number;
  total_cents: number;
  gift_cents?: number; // paid with a gift card
  discount_code: string | null;
  created_at: string;
  items: {
    id: string;
    product_id: string | null;
    variant_id: string | null;
    name: string;
    variant_label: string | null;
    unit_price_cents: number;
    quantity: number;
  }[];
  card_label?: string | null; // which card paid, e.g. "Visa •••• 4242"
  refunded_cents?: number;
  signed?: boolean;
  source?: "online" | "pos";
  pay_method?: "reader" | "phone" | "cash" | "gift" | "other" | null;
  tip_cents?: number;
  sold_by?: string | null;
}

export interface TimeEntry {
  id: string;
  user_id: string;
  name: string;
  clock_in: string;
  clock_out: string | null;
  minutes: number;
  note: string | null;
  edited_at: string | null;
  edited_by_name: string | null;
}

export interface MyClock {
  open_entry: TimeEntry | null;
  today_minutes: number;
  week_minutes: number;
  recent: TimeEntry[];
}

export interface PersonHours {
  user_id: string;
  name: string;
  email: string;
  role: Role | null; // null = no longer on the team
  minutes: number;
  on_clock: boolean;
  pay_rate_cents: number | null;
  est_pay_cents: number | null;
}

export interface Timesheet {
  start: string;
  end: string;
  people: PersonHours[];
  entries: TimeEntry[];
}

export interface PublicService {
  id: string;
  name: string;
  description: string;
  duration_minutes: number;
  price_cents: number;
  capacity: number; // 1 = appointment, more = group (tour, class)
  staff: StaffOption[];
  pay_mode: "visit" | "deposit" | "full"; // what's paid online when booking
  deposit_cents: number; // per person, for a deposit
  add_ons?: { name: string; price_cents: number; minutes: number }[]; // extras for appointments
  staff_needed?: number; // 2 = side by side (a couples massage): booked for 2, priced per person
  size_options?: { size: string; price_cents: number; minutes: number | null }[]; // price (and length) by pet size
  at_customer?: boolean; // we come to you: the customer gives their address
  included_guests?: number | null; // a party: guests included in the price
  extra_guest_cents?: number;
  max_guests?: number | null;
}

export interface StaffOption {
  id: string;
  name: string;
  title: string | null;
  photo_url: string | null;
}

export interface TeamMember extends StaffOption {
  bio: string;
  specialties: string[];
  services: string[]; // service ids they can be booked for
}

export interface Slot {
  start: string; // ISO time in the business's time zone
  staff_ids: string[];
  seats_left: number | null;
}

export interface Booking {
  id: string;
  service_id: string | null;
  service_name: string;
  add_ons?: { name: string; price_cents: number; minutes: number }[]; // chosen extras
  room_name?: string | null; // the room it's in
  extra_staff_names?: string[]; // side by side: the others working on it
  profile_summary?: string | null; // the pet, vehicle, child or student it's for
  job_status?: string | null; // job tracking: the step it's at
  address?: string | null; // visits at the customer's
  zip?: string | null;
  photos?: { url: string; caption: string; at: string }[]; // the team's job photos
  guests?: number | null; // parties: how many are coming
  forms_needed?: number; // people who must sign the waiver / intake form (0 = none)
  forms_signed?: number;
  staff_user_id: string | null;
  staff_name: string | null;
  customer_id: string | null;
  name: string;
  email: string;
  phone: string | null;
  notes: string | null;
  party_size: number;
  starts_at: string;
  ends_at: string;
  price_cents: number;
  pack_credits: number; // paid with class pack credits
  paid_cents: number; // paid online (deposit or in full)
  refunded_cents: number;
  card_label: string | null;
  discount_code?: string | null;
  discount_cents?: number;
  visit_paid_cents: number; // taken at the visit (check out)
  tip_cents: number;
  visit_method: "cash" | "card" | "other" | null;
  checked_out_at: string | null;
  series_id?: string | null; // part of a repeating series (team bookings)
  status: "confirmed" | "completed" | "no_show" | "cancelled";
  created_at: string;
  waiver_url?: string | null;
}

// ---------- Restaurants ----------

export interface ChoiceOption {
  name: string;
  price_cents: number;
}

export interface ChoiceGroup {
  name: string;
  min: number; // 0 = optional
  max: number;
  options: ChoiceOption[];
}

export type MenuTag = "vegan" | "vegetarian" | "gluten_free" | "dairy_free" | "spicy" | "nuts" | "halal" | "kosher" | "popular" | "new";

export interface MenuItem {
  id: string;
  section_id: string;
  name: string;
  description: string;
  price_cents: number;
  image_url: string | null;
  tags: MenuTag[];
  choices: ChoiceGroup[];
  sold_out: boolean;
  position: number;
}

export interface MenuSection {
  id: string;
  name: string;
  description: string | null;
  position: number;
  items: MenuItem[];
}

export interface OrderingInfo {
  open_now: boolean;
  paused: boolean;
  pickup: boolean;
  delivery: boolean;
  delivery_fee_cents: number;
  delivery_min_cents: number;
  delivery_area: string | null;
  prep_minutes: number;
  timezone: string;
  later_times: string[];
  tables?: string[]; // ordering at the table is on, for these tables
}

export interface PublicMenu {
  sections: MenuSection[];
  ordering: OrderingInfo;
}

export interface BagQuote {
  lines: { item_id: string; name: string; choices: { group: string; option: string; price_cents: number }[]; notes: string | null; unit_price_cents: number; quantity: number; line_total_cents: number }[];
  subtotal_cents: number;
  delivery_fee_cents: number;
  tip_cents: number;
  tax_cents?: number;
  tax_label?: string;
  total_cents: number;
  problems: string[];
}

export type FoodStatus = "new" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled";

export interface FoodOrder {
  id: string;
  number: number;
  kind: "pickup" | "delivery" | "table";
  table_label?: string | null; // ordered at this table (QR code)
  name: string;
  email: string;
  phone: string;
  address: Address | null;
  notes: string | null;
  scheduled_for: string | null;
  status: FoodStatus;
  subtotal_cents: number;
  delivery_fee_cents: number;
  tip_cents: number;
  total_cents: number;
  created_at: string;
  updated_at: string;
  items: { name: string; choices: { group: string; option: string; price_cents: number }[]; notes: string | null; unit_price_cents: number; quantity: number }[];
  source: "online" | "uber_eats" | "doordash";
  courier_provider: "test" | "doordash" | "uber" | null;
  courier_status: "requested" | "assigned" | "picked_up" | "delivered" | "cancelled" | "failed" | null;
  courier_name: string | null;
  courier_eta: string | null;
  courier_tracking_url: string | null;
  courier_fee_cents: number | null;
  notice?: string | null;
}

// ---------- Real estate ----------

export type PropertyType = "house" | "condo" | "apartment" | "townhouse" | "land" | "commercial" | "other";
export type ListingStatus = "draft" | "active" | "pending" | "sold" | "rented" | "off_market";

export interface PropertyFields {
  title: string;
  listing_type: "sale" | "rent";
  status: ListingStatus;
  property_type: PropertyType;
  price_cents: number;
  bedrooms: number | null;
  bathrooms: string | number | null;
  area_sqft: number | null;
  lot_sqft: number | null;
  year_built: number | null;
  parking: number | null;
  features: string[];
  description: string;
  images: string[];
  tour_url: string | null;
  open_houses: { starts_at: string; ends_at: string }[];
}

export interface PublicProperty extends PropertyFields {
  id: string;
  address: Partial<Address>;
  agent: { id: string; name: string; title: string | null; photo_url: string | null } | null;
}

export interface Property extends PropertyFields {
  id: string;
  address: Address;
  show_address: boolean;
  agent_id: string | null;
  agent_name: string | null;
  leads: number;
  created_at: string;
  updated_at: string;
}

export interface Inquiry {
  id: string;
  property_id: string | null;
  property_title: string | null;
  kind: "question" | "showing";
  name: string;
  email: string;
  phone: string | null;
  message: string;
  preferred_times: string | null;
  status: "new" | "contacted" | "showing" | "closed";
  agent_id: string | null;
  agent_name: string | null;
  notes: string | null;
  created_at: string;
}

// ---------- Tours & tickets ----------

export interface TicketType {
  name: string;
  price_cents: number; // for a table: the deposit paid online
  capacity: number | null;
  guests?: number | null; // a VIP table or package: people one booking admits
  min_spend_cents?: number | null; // spent at the venue on the night (the deposit counts)
  description?: string | null;
}

export interface TourFields {
  name: string;
  summary: string;
  description: string;
  itinerary: { title: string; details: string }[];
  duration_minutes: number;
  meeting_point: string | null;
  includes: string[];
  excludes: string[];
  bring: string[];
  languages: string[];
  difficulty: "easy" | "moderate" | "challenging" | null;
  min_age: number | null;
  images: string[];
  ticket_types: TicketType[];
  max_per_order: number;
  cancel_hours: number;
  operator_name: string | null; // a partner's tour, sold and booked on this site
  booking_mode: "instant" | "request" | "live";
  confirm_hours: number;
}

export type Supplier = "fareharbor" | "viator" | "bokun" | "rezdy" | "peek" | "direct" | "test";

export interface Departure {
  id: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  status: "scheduled" | "cancelled";
  note: string | null;
  sold: number;
  left: number;
  left_by_type: Record<string, number>;
  term_id?: string | null; // courses: the term this class belongs to
  classes?: number | null; // on the store: how many classes the term has
  last_at?: string | null;
}

export interface PublicTour extends TourFields {
  id: string;
  from_price_cents: number;
  next_departure: string | null;
}

export interface TourDetail extends PublicTour {
  departures: Departure[];
  live_status: "ok" | "down" | null; // live tours: times straight from the operator's system
}

export interface Tour extends TourFields {
  id: string;
  active: boolean;
  fallback_to_request: boolean;
  next_departure: string | null;
  supplier: Supplier | null;
  supplier_ref: string | null;
  commission_percent: string | number | null;
}

export interface TicketOrder {
  id: string;
  number: number;
  kind: "tour" | "event";
  parent_id: string;
  parent_name: string;
  session_id: string;
  starts_at: string;
  name: string;
  email: string;
  phone: string | null;
  notes: string | null;
  lines: { type: string; quantity: number; unit_price_cents: number }[];
  quantity: number;
  total_cents: number;
  status: "requested" | "confirmed" | "declined" | "cancelled";
  payment_status: "test" | "authorized" | "captured" | "canceled" | "refunded";
  gift_cents?: number;
  confirm_by: string | null;
  supplier_confirmation: string | null;
  decline_reason: string | null;
  created_at: string;
  tickets: { id: string; type_name: string; code: string; checked_in_at: string | null; guests?: number; min_spend_cents?: number | null }[];
  waivers_needed?: number | null;
  waivers_signed?: number | null;
}

// ---------- Travel agency ----------

export type PartnerProvider = "fareharbor" | "viator" | "other";

export interface PublicPartnerTour {
  id: string;
  provider: PartnerProvider;
  provider_name: string;
  operator_name: string;
  name: string;
  summary: string;
  location: string | null;
  image_url: string | null;
  price_from_cents: number | null;
  duration_minutes: number | null;
  lightframe_url?: string | null; // FareHarbor: opens their booking window on top of the page
}

export interface PartnerTour extends Omit<PublicPartnerTour, "provider_name" | "lightframe_url"> {
  booking_url: string;
  commission_percent: string | number | null;
  active: boolean;
  position: number;
  tracked_url: string;
  clicks: number;
  bookings: number;
  commission_cents: number;
}

export interface PartnerBooking {
  id: string;
  partner_tour_id: string | null;
  tour_name: string;
  operator_name: string;
  provider: PartnerProvider;
  reference: string | null;
  customer_name: string | null;
  travel_date: string | null;
  travelers: number | null;
  gross_cents: number;
  commission_cents: number;
  status: "pending" | "paid" | "cancelled";
  notes: string | null;
  created_at: string;
}

export interface TravelProfile {
  iata_number: string | null;
  iatan_number: string | null;
  clia_number: string | null;
  seller_of_travel: { state: string; number: string }[];
  fareharbor_asn: string | null;
  viator_pid: string | null;
  viator_mcid: string | null;
  show_on_site: boolean;
}

// ---------- Payments ----------

export interface PaymentSetup {
  available: boolean;
  connected: boolean;
  ready: boolean;
  needs_info: number;
  balance_available_cents: number;
  balance_pending_cents: number;
  fee_percent: number;
  payouts?: { amount_cents: number; arrival_date: string; status: string }[];
}

// ---------- KIKI plans (billing) ----------

export type PlanKey = "starter" | "growth" | "pro" | "premium";
export type DesignKey = "studio" | "quick" | "custom";

export interface PlanCatalog {
  plans: { key: PlanKey; name: string; tagline: string; monthly_cents: number; yearly_cents: number; fee_percent: number; features: string[] }[];
  designs: { key: DesignKey; name: string; price_cents: number; description: string }[];
  trial_days: number;
}

export interface Billing {
  available: boolean;
  plan: PlanKey;
  status: string;
  interval: "month" | "year" | null;
  renews_at: string | null;
  trial_ends_at: string | null;
  cancel_at_period_end: boolean;
  trial_available: boolean;
  design_choice: DesignKey;
  design_status: "none" | "paid" | "in_progress" | "delivered";
  studio_access: boolean; // can use KIKI Studio (one-time fee, a KIKI design, or Premium)
  studio_live: boolean; // Studio has launched; until then its fee isn't charged
  fee_percent: number;
  can_manage: boolean;
}

// ---------- Events ----------

export type EventCategory = "music" | "class" | "workshop" | "food" | "sports" | "festival" | "nightlife" | "community" | "other";

export interface EventItem {
  id: string;
  name: string;
  summary: string;
  description: string;
  category: EventCategory;
  duration_minutes: number;
  venue_name: string | null;
  venue_address: string | null;
  online_url: string | null;
  lineup: string[];
  min_age: number | null;
  images: string[];
  ticket_types: TicketType[];
  max_per_order: number;
  cancel_hours: number; // -1 = no cancellations
  active: boolean;
  course: boolean; // enrol once for a whole term
  next_date: string | null;
  dates_ahead: number;
  sold_ahead: number;
}

export interface PublicEvent {
  id: string;
  name: string;
  summary: string;
  description: string;
  category: EventCategory;
  duration_minutes: number;
  venue_name: string | null;
  venue_address: string | null;
  online: boolean;
  lineup: string[];
  min_age: number | null;
  images: string[];
  ticket_types: TicketType[];
  max_per_order: number;
  cancel_hours: number;
  from_price_cents: number;
  next_date: string | null;
  course?: boolean;
  dates: Departure[];
}

// ---------- Memberships ----------

export interface MemberPlan {
  id: string;
  name: string;
  description: string;
  perks: string[];
  price_cents: number;
  interval: "month" | "year";
  max_members: number | null;
  active: boolean;
  position: number;
  members: number;
}

export interface ClubMember {
  id: string;
  number: number;
  plan_id: string;
  plan_name: string;
  name: string;
  email: string;
  status: string; // active | trialing | past_due | canceled | unpaid | test
  price_cents: number;
  interval: "month" | "year";
  renews_at: string | null;
  cancel_at_period_end: boolean;
  started_at: string | null;
  ended_at: string | null;
}

export interface PublicMemberPlan {
  id: string;
  name: string;
  description: string;
  perks: string[];
  price_cents: number;
  interval: "month" | "year";
  full: boolean;
}

export interface MemberPage extends Omit<ClubMember, "plan_id"> {
  perks: string[];
  access_key: string;
  waiver_url?: string | null;
}

// ---------- Quotes & invoices ----------

export interface DocLine { description: string; quantity: number; unit_cents: number }

export interface Doc {
  id: string;
  kind: "quote" | "invoice";
  number: number;
  label: string;
  status: "draft" | "sent" | "accepted" | "declined" | "invoiced" | "paid" | "void" | "overdue" | "expired";
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  customer_address: string | null;
  title: string;
  lines: DocLine[];
  discount_cents: number;
  tax_percent: string;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  paid_cents: number;
  deposit_percent: number;
  deposit_cents: number;
  due_now_cents: number;
  notes: string;
  valid_until: string | null;
  due_date: string | null;
  from_quote_id: string | null;
  signed_name: string | null;
  decline_reason: string | null;
  sent_at: string | null;
  viewed_at: string | null;
  accepted_at: string | null;
  paid_at: string | null;
  repeat_every?: "week" | "2weeks" | "month" | "quarter" | "year" | null; // sends a fresh copy on a schedule
  repeat_until?: string | null;
  next_issue_on?: string | null;
  repeat_of_id?: string | null; // sent automatically from a repeating invoice
  created_at: string;
  payments: { amount_cents: number; method: string; ref: string | null; by_email: string | null; created_at: string }[];
  link: string;
}

// ---------- Rentals ----------

export interface RentalItem {
  id: string;
  name: string;
  category: string | null;
  description: string;
  images: string[];
  kind?: "equipment" | "boarding" | "lodging"; // the words on the store (boarding: drop off / pick up, and which pet)
  weekend_price_cents?: number | null; // nightly: Friday and Saturday nights
  seasons?: { name: string; start: string; end: string; price_cents: number }[]; // "MM-DD" ranges
  cleaning_fee_cents?: number; // once per stay
  tax_percent?: string | number | null; // its own rate (lodging tax)
  max_guests?: number | null;
  rate_unit: "hour" | "day" | "night";
  price_cents: number;
  units: number;
  min_length: number;
  max_length: number;
  deposit_cents: number;
  pickup_time: string;
  return_time: string;
  buffer_minutes?: number;
  location: string | null;
  cancel_hours: number;
  active?: boolean;
}

export interface Rental {
  id: string;
  number: number;
  item_id: string;
  item_name: string;
  rate_unit: "hour" | "day" | "night";
  quantity: number;
  length: number;
  starts_at: string;
  ends_at: string;
  name: string;
  email: string;
  phone: string | null;
  notes: string | null;
  total_cents: number;
  gift_cents: number;
  deposit_cents: number;
  damage_cents: number;
  damage_note: string | null;
  profile_summary?: string | null; // boarding: the pet staying
  guests?: number | null;
  card_on_file: boolean;
  status: "confirmed" | "out" | "returned" | "cancelled";
  picked_up_at: string | null;
  returned_at: string | null;
  created_at: string;
}

/** A published news / blog post (the store's /news pages and KIKI Studio's "Latest news" block). */
export interface PublicPost {
  title: string;
  slug: string;
  excerpt: string;
  cover_image: string | null;
  cover_alt: string;
  published_at: string | null;
  pinned: boolean;
  author: string;
}
export interface PublicPostFull extends PublicPost { body: string }
export interface PostPage { posts: PublicPost[]; more: boolean }
