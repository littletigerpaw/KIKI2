"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { EventsManager } from "@/components/events/events-manager";

export default function EventsPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="events" label="Events">
      <EventsManager businessId={business.id} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
