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
