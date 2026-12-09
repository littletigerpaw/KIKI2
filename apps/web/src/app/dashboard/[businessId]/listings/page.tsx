"use client";

import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { HoursAndRules } from "@/components/hours/hours-rules";
import { Leads } from "@/components/listings/leads";
import { ListingsManager } from "@/components/listings/listings-manager";

export default function ListingsPage() {
  const { business } = useBusiness();
  const [view, setView] = useState<"listings" | "leads" | "hours">("listings");
  return (
    <div className="space-y-6">
      <div className="flex gap-1 rounded-lg bg-slate-200/70 p-1 text-sm font-semibold sm:w-fit">
        {([["listings", "Listings"], ["leads", "Leads"], ["hours", "Hours & rules"]] as const).map(([v, label]) => (
          <button key={v} onClick={() => setView(v)} className={`flex-1 rounded-md px-4 py-1.5 sm:flex-none ${view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
            {label}
          </button>
        ))}
      </div>
      {view === "listings" && <ListingsManager businessId={business.id} canDelete={business.role !== "staff"} />}
      {view === "leads" && <Leads businessId={business.id} />}
      {view === "hours" && <HoursAndRules businessId={business.id} modules={["listings"]} manager={business.role !== "staff"} />}
    </div>
  );
}
