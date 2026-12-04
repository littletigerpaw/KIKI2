"use client";

import { useBusiness } from "@/components/business-context";
import { InvoicesManager } from "@/components/invoices/invoices-manager";

export default function InvoicesPage() {
  const { business } = useBusiness();
  return <InvoicesManager businessId={business.id} businessName={business.name} manager={business.role !== "staff"} />;
}
