"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { RentalsManager } from "@/components/rentals/rentals-manager";

export default function RentalsPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="rentals" label="Rentals">
      <RentalsManager businessId={business.id} timeZone={business.timezone} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
