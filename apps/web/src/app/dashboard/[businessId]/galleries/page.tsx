"use client";

import { useBusiness } from "@/components/business-context";
import { GalleriesManager } from "@/components/galleries/galleries";

export default function GalleriesPage() {
  const { business } = useBusiness();
  return <GalleriesManager businessId={business.id} manager={business.role !== "staff"} />;
}
