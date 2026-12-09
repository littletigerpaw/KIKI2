"use client";

import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { HoursAndRules } from "@/components/hours/hours-rules";
import { AgencyProfile } from "@/components/tours/agency-profile";
import { Commissions } from "@/components/tours/commissions";
import { Connections } from "@/components/tours/connections";
import { PartnerTours } from "@/components/tours/partner-tours";
import { Requests } from "@/components/tours/requests";
import { ToursManager } from "@/components/tours/tours-manager";

const VIEWS = [
  ["own", "Tours"],
  ["requests", "Requests"],
  ["commissions", "Commissions"],
  ["connections", "Connections"],
  ["partners", "Affiliate links"],
  ["agency", "Agency profile"],
  ["hours", "Hours & rules"],
] as const;

export default function ToursPage() {
  const { business } = useBusiness();
  const manager = business.role !== "staff";
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("own");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/70 p-1 text-sm font-semibold sm:w-fit">
        {VIEWS.map(([value, label]) => (
          <button key={value} onClick={() => setView(value)} className={`rounded-md px-4 py-1.5 ${view === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
            {label}
          </button>
        ))}
      </div>
      {view === "own" && <ToursManager businessId={business.id} manager={manager} />}
      {view === "requests" && <Requests businessId={business.id} />}
      {view === "connections" && <Connections businessId={business.id} />}
      {view === "partners" && <PartnerTours businessId={business.id} manager={manager} />}
      {view === "commissions" && <Commissions businessId={business.id} manager={manager} />}
      {view === "agency" && <AgencyProfile businessId={business.id} manager={manager} />}
      {view === "hours" && <HoursAndRules businessId={business.id} modules={["tours"]} manager={manager} />}
    </div>
  );
}
