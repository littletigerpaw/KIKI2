"use client";

import { useBusiness } from "@/components/business-context";
import { InPersonSales } from "@/components/pos/in-person-sales";

export default function InPersonPage() {
  const { business } = useBusiness();
  return <InPersonSales businessId={business.id} timeZone={business.timezone} manager={business.role !== "staff"} />;
}
