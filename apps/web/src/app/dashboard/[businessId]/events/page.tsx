"use client";

import { useBusiness } from "@/components/business-context";
import { EventsManager } from "@/components/events/events-manager";

export default function EventsPage() {
  const { business } = useBusiness();
  return <EventsManager businessId={business.id} manager={business.role !== "staff"} />;
}
