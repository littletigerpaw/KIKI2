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
}
