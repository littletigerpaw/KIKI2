"use client";

import { useBusiness } from "@/components/business-context";
import { ToursManager } from "@/components/tours/tours-manager";

export default function ToursPage() {
  const { business } = useBusiness();
  return <ToursManager businessId={business.id} manager={business.role !== "staff"} />;
}
