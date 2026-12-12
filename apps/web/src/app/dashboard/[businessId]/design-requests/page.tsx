"use client";

import { useBusiness } from "@/components/business-context";
import { DesignRequests } from "@/components/design-requests/design-requests";

export default function DesignRequestsPage() {
  const { business } = useBusiness();
  return <DesignRequests businessId={business.id} manager={business.role !== "staff"} />;
}
