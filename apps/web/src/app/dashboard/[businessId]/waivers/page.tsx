"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { WaiversManager } from "@/components/waivers/waivers-manager";

export default function WaiversPage() {
  const { business } = useBusiness();
  const host = business.domains.find((d) => d.is_primary)?.hostname ?? business.domains[0]?.hostname ?? "";
  return (
    <ModulePage module="waivers" label="Waivers & forms">
      <WaiversManager businessId={business.id} storeHost={host} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
