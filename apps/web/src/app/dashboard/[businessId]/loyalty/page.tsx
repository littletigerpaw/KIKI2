"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { LoyaltyManager } from "@/components/loyalty/loyalty-manager";

export default function LoyaltyPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="loyalty" label="Loyalty & rewards">
      <LoyaltyManager businessId={business.id} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
