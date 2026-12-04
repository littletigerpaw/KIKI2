"use client";

import { useBusiness } from "@/components/business-context";
import { RentalsManager } from "@/components/rentals/rentals-manager";

export default function RentalsPage() {
  const { business } = useBusiness();
  return <RentalsManager businessId={business.id} timeZone={business.timezone} manager={business.role !== "staff"} />;
}
