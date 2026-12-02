// The shapes the KIKI API returns (see backend/app/schemas.py).

export type Role = "owner" | "admin" | "staff";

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

export interface BusinessDetail extends Omit<MyBusiness, "address"> {
  modules: ModuleState[];
  domains: Domain[];
}

export interface Catalog {
  industries: Record<string, string>;
  modules: Record<string, string>;
}

export interface Site {
  id: string;
  name: string;
  design: Design;
  published_at: string | null;
  updated_at: string;
}

export interface PublicSite {
  business_name: string;
  hostname: string;
  design: Design;
  published_at: string;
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
  pages: { id: string; name: string; path: string; rootId: string }[];
  nodes: Record<string, DesignNode>;
}

export interface Member {
  user_id: string;
  email: string;
  display_name: string | null;
  role: Role;
  joined_at: string;
  pay_rate_cents: number | null; // hourly; only sent to owners and admins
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
  hostname: string;
  primary_color: string;
  sells_online: boolean;
  takes_bookings: boolean;
  timezone: string;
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
}

export interface Product {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  images: string[];
  category: string | null;
  stock: number | null;
  status: "active" | "draft";
  options: ProductOption[];
  variants: Variant[];
  created_at: string;
  updated_at: string;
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
  code_error: string | null;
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
  status: "paid" | "fulfilled" | "delivered" | "cancelled"; // fulfilled = shipped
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
  total_cents: number;
  discount_code: string | null;
  created_at: string;
  items: {
    product_id: string | null;
    variant_id: string | null;
    name: string;
    variant_label: string | null;
    unit_price_cents: number;
    quantity: number;
  }[];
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
  status: "confirmed" | "completed" | "no_show" | "cancelled";
  created_at: string;
}
