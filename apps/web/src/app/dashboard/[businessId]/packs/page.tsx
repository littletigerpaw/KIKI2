"use client";

import { useBusiness } from "@/components/business-context";
import { PacksManager } from "@/components/packs/packs-manager";

export default function PacksPage() {
  const { business } = useBusiness();
  return <PacksManager businessId={business.id} manager={business.role !== "staff"} />;
}
