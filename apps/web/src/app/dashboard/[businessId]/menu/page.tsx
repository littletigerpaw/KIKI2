"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { DeliveryApps } from "@/components/restaurant/delivery-apps";
import { MenuEditor } from "@/components/restaurant/menu-editor";
import { OrderingSettingsCard } from "@/components/restaurant/ordering-settings";
import { TableOrderingCard } from "@/components/restaurant/table-ordering";

export default function MenuPage() {
  const { business } = useBusiness();
  const manager = business.role !== "staff";
  return (
    <ModulePage module="menu" label="Menu">
      <div className="space-y-6">
        <MenuEditor businessId={business.id} manager={manager} />
        <OrderingSettingsCard businessId={business.id} manager={manager} />
        <TableOrderingCard businessId={business.id} manager={manager} />
        {manager && <DeliveryApps businessId={business.id} />}
      </div>
    </ModulePage>
  );
}
