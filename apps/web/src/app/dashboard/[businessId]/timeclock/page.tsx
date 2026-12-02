"use client";

import { useBusiness } from "@/components/business-context";
import { PunchCard } from "@/components/timeclock/punch-card";
import { Timesheets } from "@/components/timeclock/timesheets";

export default function TimeClockPage() {
  const { business } = useBusiness();
  return (
    <div className="space-y-6">
      <PunchCard businessId={business.id} />
      <Timesheets businessId={business.id} manager={business.role !== "staff"} />
    </div>
  );
}
