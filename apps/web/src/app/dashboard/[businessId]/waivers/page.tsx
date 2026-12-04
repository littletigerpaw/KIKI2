"use client";

import { useBusiness } from "@/components/business-context";
import { WaiversManager } from "@/components/waivers/waivers-manager";

export default function WaiversPage() {
  const { business } = useBusiness();
  const host = business.domains.find((d) => d.is_primary)?.hostname ?? business.domains[0]?.hostname ?? "";
  return <WaiversManager businessId={business.id} storeHost={host} manager={business.role !== "staff"} />;
}
