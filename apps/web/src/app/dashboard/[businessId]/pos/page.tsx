"use client";

import { useBusiness } from "@/components/business-context";
import { PosScreen } from "@/components/pos/pos-screen";

export default function PosPage() {
  const { business } = useBusiness();
  return <PosScreen businessId={business.id} manager={business.role !== "staff"} />;
}
