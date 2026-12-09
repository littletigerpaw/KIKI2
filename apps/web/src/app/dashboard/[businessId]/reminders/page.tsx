"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { RemindersManager } from "@/components/reminders/reminders-manager";

export default function RemindersPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="reminders" label="Reminders">
      <RemindersManager businessId={business.id} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
