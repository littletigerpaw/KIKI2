"use client";

import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { Leads } from "@/components/listings/leads";
import { ListingsManager } from "@/components/listings/listings-manager";

export default function ListingsPage() {
  const { business } = useBusiness();
  const [view, setView] = useState<"listings" | "leads">("listings");
  return (
    <div className="space-y-6">
      <div className="flex gap-1 rounded-lg bg-slate-200/70 p-1 text-sm font-semibold sm:w-fit">
        {(["listings", "leads"] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} className={`flex-1 rounded-md px-4 py-1.5 capitalize sm:flex-none ${view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
            {v}
          </button>
        ))}
      </div>
      {view === "listings" ? <ListingsManager businessId={business.id} canDelete={business.role !== "staff"} /> : <Leads businessId={business.id} />}
    </div>
  );
}
