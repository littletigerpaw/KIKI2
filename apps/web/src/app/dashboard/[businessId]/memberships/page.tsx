"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { MembershipsManager } from "@/components/memberships/memberships-manager";

export default function MembershipsPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="memberships" label="Memberships">
      <MembershipsManager businessId={business.id} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
