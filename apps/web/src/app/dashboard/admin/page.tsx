"use client";

import Link from "next/link";
import { useState } from "react";
import { AnnouncementsTab } from "@/components/admin/announcements-tab";
import { BotTab } from "@/components/admin/bot-tab";
import { BusinessesTab } from "@/components/admin/businesses-tab";
import { DesignsTab } from "@/components/admin/designs-tab";
import { ErrorsTab } from "@/components/admin/errors-tab";
import { GrowthTab } from "@/components/admin/growth-tab";
import { HealthTab } from "@/components/admin/health-tab";
import { KeysTab } from "@/components/admin/keys-tab";
import { SecurityTab } from "@/components/admin/security-tab";
import { SupportTab } from "@/components/admin/support-tab";
import { useMe } from "@/components/me-context";
import { Loading } from "@/components/ui";

const TABS = [
  ["businesses", "Businesses"],
  ["growth", "Growth"],
  ["support", "Support"],
  ["announcements", "Announcements"],
  ["designs", "Designs"],
  ["errors", "Errors"],
  ["bot", "Bot"],
  ["health", "Health & jobs"],
  ["security", "Security"],
  ["keys", "Bot keys & activity"],
] as const;
type Tab = (typeof TABS)[number][0];

/** KIKI's own console: every business, errors, system health, scheduled jobs and keys for KIKI's tools. */
export default function AdminPage() {
  const { me } = useMe();
  const [tab, setTab] = useState<Tab>(() => {
    const hash = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
    return (TABS.find(([k]) => k === hash)?.[0] ?? "businesses") as Tab;
  });

  if (!me) return <Loading />;
  if (!me.kiki_admin) return <p className="py-16 text-center text-slate-500">This page is for the KIKI team.</p>;

  function choose(t: Tab) {
    setTab(t);
    history.replaceState(null, "", `#${t}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">KIKI admin</h1>
          <p className="text-sm text-slate-500">Run the platform: businesses, errors, health and maintenance.</p>
        </div>
        <Link href="/dashboard" className="text-sm font-medium text-slate-600 hover:text-indigo-600">← Your businesses</Link>
      </div>
      <nav className="flex gap-1 border-b border-slate-200" aria-label="Admin sections">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => choose(k)} aria-current={tab === k ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {label}
          </button>
        ))}
      </nav>
      {tab === "businesses" && <BusinessesTab />}
      {tab === "growth" && <GrowthTab />}
      {tab === "support" && <SupportTab />}
      {tab === "announcements" && <AnnouncementsTab />}
      {tab === "designs" && <DesignsTab />}
      {tab === "errors" && <ErrorsTab />}
      {tab === "bot" && <BotTab />}
      {tab === "health" && <HealthTab />}
      {tab === "security" && <SecurityTab />}
      {tab === "keys" && <KeysTab />}
    </div>
  );
}
