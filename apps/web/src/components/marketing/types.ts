export interface Tracking {
  meta_pixel_id: string | null;
  google_tag_id: string | null;
  tiktok_pixel_id: string | null;
}

export interface FeedInfo {
  xml_url: string;
  csv_url: string;
  items: number;
  products_without_photos: number;
}

export interface MarketingOverview {
  tracking: Tracking;
  store_url: string;
  feed: FeedInfo | null;
}

export type Platform = "instagram" | "facebook" | "tiktok" | "google" | "pinterest" | "snapchat" | "youtube" | "email" | "other";

export interface Campaign {
  id: string;
  name: string;
  platform: Platform;
  platform_name: string;
  code: string;
  landing_path: string;
  spend_cents: number | null;
  starts_on: string | null;
  ends_on: string | null;
  notes: string | null;
  link: string;
  visits: number;
  orders: number;
  revenue_cents: number;
  conversion_rate: number | null;
  roas: number | null;
}

export interface SourceResult {
  source: string;
  campaign: string | null;
  visits: number;
  orders: number;
  revenue_cents: number;
}

export interface CampaignReport {
  campaigns: Campaign[];
  other_sources: SourceResult[];
}
