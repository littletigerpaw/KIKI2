"use client";

import Link from "next/link";
import { useState } from "react";
import { AnnouncementsTab } from "@/components/admin/announcements-tab";
import { BotTab } from "@/components/admin/bot-tab";
import { BusinessesTab } from "@/components/admin/businesses-tab";
import { DesignsTab } from "@/components/admin/designs-tab";
import { AppsTab } from "@/components/admin/apps-tab";
import { ErrorsTab } from "@/components/admin/errors-tab";
import { GrowthTab } from "@/components/admin/growth-tab";
import { HealthTab } from "@/components/admin/health-tab";
import { KeysTab } from "@/components/admin/keys-tab";
import { SecurityTab } from "@/components/admin/security-tab";
import { SupportTab } from "@/components/admin/support-tab";
import { TeamTab } from "@/components/admin/team-tab";
import { useMe } from "@/components/me-context";
import { Loading } from "@/components/ui";

const TABS = [
  ["businesses", "Businesses"],
  ["growth", "Growth"],
  ["support", "Support"],
  ["announcements", "Announcements"],
  ["designs", "Designs"],
  ["apps", "App listings"],
  ["errors", "Errors"],
  ["bot", "Bot"],
  ["health", "Health & jobs"],
  ["security", "Security"],
  ["keys", "Bot keys & activity"],
  ["team", "Team"],
] as const;
type Tab = (typeof TABS)[number][0];
const SUPER_ONLY: Tab[] = ["announcements", "security", "keys", "team"]; // the server refuses these to other roles anyway
const ROLE_NAMES: Record<string, string> = { super: "Super admin", support: "Support", designer: "Designer", viewer: "Read-only" };

/** KIKI's own console: every business, errors, system health, scheduled jobs and keys for KIKI's tools. */
export default function AdminPage() {
  const { me } = useMe();
  const [tab, setTab] = useState<Tab>(() => {
    const hash = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
    return (TABS.find(([k]) => k === hash)?.[0] ?? "businesses") as Tab;
  });

  if (!me) return <Loading />;
  if (!me.kiki_admin) return <p className="py-16 text-center text-slate-500">This page is for the KIKI team.</p>;
  const isSuper = me.kiki_role === "super";
  const tabs = TABS.filter(([k]) => isSuper || !SUPER_ONLY.includes(k));
  const shown: Tab = tabs.some(([k]) => k === tab) ? tab : "businesses";

  function choose(t: Tab) {
    setTab(t);
    history.replaceState(null, "", `#${t}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">KIKI admin</h1>
          <p className="text-sm text-slate-500">Run the platform: businesses, errors, health and maintenance. You&apos;re signed in as <span className="font-medium text-slate-700">{ROLE_NAMES[me.kiki_role ?? "viewer"]}</span>.</p>
        </div>
        <Link href="/dashboard" className="text-sm font-medium text-slate-600 hover:text-indigo-600">← Your businesses</Link>
      </div>
      <nav className="flex gap-1 border-b border-slate-200" aria-label="Admin sections">
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => choose(k)} aria-current={shown === k ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${shown === k ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {label}
          </button>
        ))}
      </nav>
      {shown === "businesses" && <BusinessesTab />}
      {shown === "growth" && <GrowthTab />}
      {shown === "support" && <SupportTab />}
      {shown === "announcements" && <AnnouncementsTab />}
      {shown === "designs" && <DesignsTab />}
      {shown === "apps" && <AppsTab />}
      {shown === "errors" && <ErrorsTab />}
      {shown === "bot" && <BotTab />}
      {shown === "health" && <HealthTab />}
      {shown === "security" && <SecurityTab />}
      {shown === "keys" && <KeysTab />}
      {shown === "team" && <TeamTab />}
    </div>
  );
}
