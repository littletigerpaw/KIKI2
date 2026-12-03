"use client";

import { useBusiness } from "@/components/business-context";
import { Kitchen } from "@/components/restaurant/kitchen";

export default function KitchenPage() {
  const { business } = useBusiness();
  return <Kitchen businessId={business.id} />;
}
