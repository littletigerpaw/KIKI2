"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { InvoicesManager } from "@/components/invoices/invoices-manager";

export default function InvoicesPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="invoices" label="Quotes & invoices">
      <InvoicesManager businessId={business.id} businessName={business.name} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
