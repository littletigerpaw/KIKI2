"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { WaitlistManager } from "@/components/waitlist/waitlist-manager";

export default function WaitlistDashboardPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="waitlist" label="Waitlists">
      <WaitlistManager businessId={business.id} timeZone={business.timezone} />
    </ModulePage>
  );
}
