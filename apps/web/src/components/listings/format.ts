import type { PropertyFields, PropertyType } from "@/lib/types";

const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** "$450,000" for sale, "$2,400/mo" for rent. */
export const price = (p: Pick<PropertyFields, "price_cents" | "listing_type">) =>
  `${whole.format(p.price_cents / 100)}${p.listing_type === "rent" ? "/mo" : ""}`;

export const TYPE_LABEL: Record<PropertyType, string> = {
  house: "House",
  condo: "Condo",
  apartment: "Apartment",
  townhouse: "Townhouse",
  land: "Land",
  commercial: "Commercial",
  other: "Other",
};

/** "3 bd · 2.5 ba · 1,800 sq ft" */
export function facts(p: Pick<PropertyFields, "bedrooms" | "bathrooms" | "area_sqft">) {
  return [
    p.bedrooms != null && `${p.bedrooms} bd`,
    p.bathrooms != null && `${Number(p.bathrooms)} ba`,
    p.area_sqft != null && `${p.area_sqft.toLocaleString()} sq ft`,
  ]
    .filter(Boolean)
    .join(" · ");
}
