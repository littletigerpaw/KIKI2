"use client";

import { useBusiness } from "@/components/business-context";
import { MembershipsManager } from "@/components/memberships/memberships-manager";

export default function MembershipsPage() {
  const { business } = useBusiness();
  return <MembershipsManager businessId={business.id} manager={business.role !== "staff"} />;
}
