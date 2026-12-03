"use client";

import { useBusiness } from "@/components/business-context";
import { MenuEditor } from "@/components/restaurant/menu-editor";
import { OrderingSettingsCard } from "@/components/restaurant/ordering-settings";

export default function MenuPage() {
  const { business } = useBusiness();
  const manager = business.role !== "staff";
  return (
    <div className="space-y-6">
      <MenuEditor businessId={business.id} manager={manager} />
      <OrderingSettingsCard businessId={business.id} manager={manager} />
    </div>
  );
}
