"use client";

import { useState } from "react";
import { Button, Card, ErrorNote } from "@/components/ui";
import { API_URL } from "@/lib/config";
import { getEmail } from "@/lib/session";

const APPS = [
  { name: "Uber Eats", how: "Your menu and orders sync with KIKI once KIKI is an approved Uber Eats integration partner." },
  { name: "DoorDash", how: "Your menu and orders sync with KIKI once KIKI is an approved DoorDash integration partner." },
];

/** Selling inside the Uber Eats and DoorDash apps: what's ready now, and what's coming. */
export function DeliveryApps({ businessId }: { businessId: string }) {
  const [error, setError] = useState<string>();

  async function download() {
    setError(undefined);
    const res = await fetch(`${API_URL}/businesses/${businessId}/menu/export.csv`, { headers: { Authorization: `Bearer dev:${getEmail()}` } });
    if (!res.ok) return setError("Couldn't download the menu. Please try again.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await res.blob());
    link.download = "menu.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <Card
      title="Delivery apps"
      description="Sell in the Uber Eats and DoorDash apps too. Their orders will show on your Kitchen board with an Uber Eats or DoorDash label."
    >
      <ul className="space-y-3">
        {APPS.map((a) => (
          <li key={a.name} className="flex items-start justify-between gap-4 rounded-lg p-3 ring-1 ring-slate-200">
            <span>
              <span className="font-medium text-slate-900">{a.name}</span>
              <span className="block text-sm text-slate-500">{a.how}</span>
            </span>
            <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">Coming soon</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={download}>Download menu (CSV)</Button>
        <p className="text-sm text-slate-500">Send this when signing up with Uber Eats or DoorDash, so they can set up your menu.</p>
      </div>
      <div className="mt-2">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Card>
  );
}
