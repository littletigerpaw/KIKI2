"use client";

import { useBusiness } from "@/components/business-context";
import { RemindersManager } from "@/components/reminders/reminders-manager";

export default function RemindersPage() {
  const { business } = useBusiness();
  return <RemindersManager businessId={business.id} manager={business.role !== "staff"} />;
}
