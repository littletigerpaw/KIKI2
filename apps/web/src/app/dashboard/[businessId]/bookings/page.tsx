"use client";

import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { HoursAndRules, type HoursOut } from "@/components/hours/hours-rules";
import { Schedule } from "@/components/bookings/schedule";
import { Services } from "@/components/bookings/services";
import { TeamClasses } from "@/components/classes/team-classes";
import { TablesCard } from "@/components/bookings/tables";
import { TeamAvailability } from "@/components/bookings/team-availability";
import { TeamProfiles } from "@/components/bookings/team-profiles";
import { Loading } from "@/components/ui";
import { useApi } from "@/lib/use-api";
import type { BookingSettings } from "@/components/bookings/types";

export default function BookingsPage() {
  const { business } = useBusiness();
  const manager = business.role !== "staff";
  const [view, setView] = useState<"schedule" | "classes" | "services" | "team" | "tables" | "hours">("schedule");
  const on = (module: string) => business.modules.some((m) => m.module === module && m.enabled);
  const { data: settings, reload } = useApi<BookingSettings>(`/businesses/${business.id}/booking-settings`);
  const { data: allHours, setData: setAllHours } = useApi<HoursOut>(`/businesses/${business.id}/hours`);

  if (!settings) return <Loading />;
  // Bookings follow the business hours unless they have their own.
  const own = allHours?.modules.find((m) => m.module === "bookings");
  const noHours = own?.own_hours ? own.hours.length === 0 : settings.hours.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex gap-1 rounded-lg bg-slate-200/70 p-1 text-sm font-semibold sm:w-fit">
        {(
          [
            ["schedule", "Schedule"],
            ...(on("bookings") ? ([["classes", "Classes"], ["services", "Services"], ["team", "Team"]] as const) : []),
            ...(on("reservations") ? ([["tables", "Tables"]] as const) : []),
            ["hours", "Hours & rules"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            onClick={() => setView(value)}
            className={`flex-1 rounded-md px-4 py-1.5 sm:flex-none ${view === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {noHours && view !== "hours" && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
          Customers can&apos;t book yet: set your opening hours under{" "}
          <button onClick={() => setView("hours")} className="font-semibold underline">
            Hours &amp; rules
          </button>
          .
        </p>
      )}
      {view === "schedule" && <Schedule businessId={business.id} timeZone={settings.timezone} inStore={business.in_store} />}
      {view === "classes" && <TeamClasses businessId={business.id} timeZone={settings.timezone} manager={manager} />}
      {view === "services" && <Services businessId={business.id} manager={manager} />}
      {view === "team" && (
        <div className="space-y-6">
          <TeamAvailability businessId={business.id} timeZone={settings.timezone} manager={manager} />
          <TeamProfiles businessId={business.id} manager={manager} />
        </div>
      )}
      {view === "tables" && <TablesCard businessId={business.id} manager={manager} />}
      {view === "hours" && <HoursAndRules businessId={business.id} modules={["bookings", "reservations"]} manager={manager} onSaved={(h) => { reload(); setAllHours(h); }} />}
    </div>
  );
}
