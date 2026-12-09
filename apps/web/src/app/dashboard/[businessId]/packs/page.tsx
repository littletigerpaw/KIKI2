"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { PacksManager } from "@/components/packs/packs-manager";

export default function PacksPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="packs" label="Class packs">
      <PacksManager businessId={business.id} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
