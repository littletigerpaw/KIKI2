"use client";

import { useBusiness } from "@/components/business-context";
import { WaitlistManager } from "@/components/waitlist/waitlist-manager";

export default function WaitlistDashboardPage() {
  const { business } = useBusiness();
  return <WaitlistManager businessId={business.id} timeZone={business.timezone} />;
}
