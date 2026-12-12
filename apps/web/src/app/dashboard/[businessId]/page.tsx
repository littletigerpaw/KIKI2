"use client";

import Link from "next/link";
import { useState } from "react";
import { useNav } from "@/components/business-shell";
import { useBusiness } from "@/components/business-context";
import { CustomersCard } from "@/components/customers-card";
import { Greeting, SetupChecklist, TodayPanel } from "@/components/overview/home";
import { useMe } from "@/components/me-context";
import { StatsPanel } from "@/components/stats-panel";
import { TeamCard } from "@/components/team-card";
import { Button, Card, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { siteUrl } from "@/lib/industries";
import type { ModuleState, Site } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { useWorkspace } from "@/lib/workspace";

const MODULE_HINTS: Record<string, string> = {
  products: "Sell products online with a cart and checkout.",
  bookings: "Let customers book appointments and classes.",
  tours: "Sell tours and trips with dates, tickets and passenger lists.",
  menu: "Show your menu and take online orders.",
  reservations: "Take table reservations.",
  listings: "List properties for sale or rent.",
  memberships: "Sell memberships and subscriptions.",
  events: "Sell tickets to your events.",
  gift_cards: "Sell gift cards and take them at every checkout.",
  reviews: "Ask customers for reviews and show ratings on your site.",
  invoices: "Send quotes and invoices; customers accept and pay online.",
  waivers: "Waivers and intake forms customers sign before they arrive.",
  rentals: "Rent out gear, vehicles or places by the hour, day or night.",
  reminders: "Email and text reminders before visits, to cut no-shows.",
  loyalty: "A stamp card: regulars earn rewards (store credit) for coming back.",
};

/** Every tool in the current workspace, so nothing is ever hidden behind the menu. */
function ToolsGrid() {
  const { business } = useBusiness();
  const { current } = useWorkspace(business);
  const groups = useNav(current ?? "online").filter((g) => g.title && g.title !== "Business");
  return (
    <Card title={current === "in_store" ? "🏪 In store" : "🌐 Online store"} description="Everything in this workspace. Switch between In store and Online at the top of the menu.">
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.title}>
            <p className="mb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase">{g.title}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {g.items.map((i) => (
                <Link key={i.href} href={i.href} className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-white hover:text-indigo-700 hover:ring-indigo-300">
                  {i.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function BusinessPage() {
  const { business, setBusiness } = useBusiness();
  const { me } = useMe();

  const canManage = business.role !== "staff";
  const primary = business.domains.find((d) => d.is_primary);
  const site = primary ? siteUrl(primary.hostname) : undefined;

  const sells = business.modules.some((m) => m.module === "products" && m.enabled);

  return (
    <div className="space-y-6">
      <Greeting timeZone={business.timezone} />
      <SetupChecklist businessId={business.id} />
      <TodayPanel businessId={business.id} />
      <ToolsGrid />
      {sells && <StatsPanel businessId={business.id} />}

      <div id="website" className="scroll-mt-6">
        <WebsiteCard businessId={business.id} address={primary?.hostname} canPublish={canManage} />
      </div>

      <ModulesCard
        businessId={business.id}
        modules={business.modules}
        canManage={canManage}
        onChange={(modules) => setBusiness({ ...business, modules })}
      />

      <div id="team" className="scroll-mt-6">
        <TeamCard businessId={business.id} myRole={business.role} myId={me?.id} staffLoginUrl={site && `${site}/staff`} />
      </div>

      <CustomersCard businessId={business.id} accountUrl={site && `${site}/account`} />

      <Card title="Web addresses" description="Connecting your own domain arrives in a later update.">
        <ul className="divide-y divide-slate-100">
          {business.domains.map((d) => (
            <li key={d.hostname} className="flex items-center justify-between py-2 text-sm">
              <span className="font-medium text-slate-800">{d.hostname}</span>
              <span className="flex gap-2">
                {d.is_primary && <Badge tone="indigo">Primary</Badge>}
                <Badge tone={d.verified ? "green" : "amber"}>{d.verified ? "Active" : "Waiting for DNS"}</Badge>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function WebsiteCard({ businessId, address, canPublish }: { businessId: string; address?: string; canPublish: boolean }) {
  const { data: sites, error, setData } = useApi<Site[]>(`/businesses/${businessId}/sites`);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string>();
  const site = sites?.[0];

  async function publish() {
    if (!site || !sites) return;
    setPublishing(true);
    setPublishError(undefined);
    try {
      const updated = await api<Site>(`/businesses/${businessId}/sites/${site.id}/publish`, { method: "POST" });
      setData(sites.map((s) => (s.id === updated.id ? updated : s)));
    } catch (e) {
      setPublishError((e as Error).message);
    } finally {
      setPublishing(false);
    }
  }

  const upToDate = site?.published_at && new Date(site.published_at) >= new Date(site.updated_at);

  return (
    <Card
      title="Website"
      description={address ? `Visitors see it at ${address}` : undefined}
      action={
        site?.published_at && address ? (
          <a
            href={siteUrl(address)}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-semibold text-indigo-600 hover:text-indigo-500"
          >
            View live site ↗
          </a>
        ) : null
      }
    >
      {error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : !site ? (
        <Loading />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm">
            <p className="font-medium text-slate-800">{site.name}</p>
            <p className="mt-1 text-slate-500">
              {site.published_at
                ? upToDate
                  ? `Live since ${fmt(site.published_at)}`
                  : `You have changes that aren't live yet (last published ${fmt(site.published_at)})`
                : "Not published yet: visitors can't see it."}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {site.published_at ? (
              <Badge tone={upToDate ? "green" : "amber"}>{upToDate ? "Live" : "Unpublished changes"}</Badge>
            ) : (
              <Badge tone="slate">Draft</Badge>
            )}
            {canPublish && (
              <Button onClick={publish} disabled={publishing || !!upToDate}>
                {publishing ? "Publishing…" : site.published_at ? "Publish changes" : "Publish site"}
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="mt-3">
        <ErrorNote>{publishError}</ErrorNote>
      </div>
      {canPublish && <p className="mt-4 text-sm"><Link href={`/studio/${businessId}`} className="font-semibold text-indigo-600 hover:text-indigo-800">Design your site in KIKI Studio →</Link></p>}
    </Card>
  );
}

function ModulesCard({
  businessId,
  modules,
  canManage,
  onChange,
}: {
  businessId: string;
  modules: ModuleState[];
  canManage: boolean;
  onChange: (modules: ModuleState[]) => void;
}) {
  const [saving, setSaving] = useState<string>();
  const [error, setError] = useState<string>();

  async function toggle(module: string) {
    const enabled = modules.filter((m) => (m.module === module ? !m.enabled : m.enabled)).map((m) => m.module);
    setSaving(module);
    setError(undefined);
    try {
      onChange(
        await api<ModuleState[]>(`/businesses/${businessId}/modules`, {
          method: "PUT",
          body: JSON.stringify({ enabled }),
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(undefined);
    }
  }

  return (
    <Card
      title="Tools"
      description={canManage ? "Switch on the tools your business needs." : "Only owners and admins can change tools."}
    >
      <ul className="divide-y divide-slate-100">
        {modules.map((m) => (
          <li key={m.module} className="flex items-center justify-between gap-4 py-3">
            <div>
              <p className="text-sm font-medium text-slate-800">{m.label}</p>
              <p className="text-sm text-slate-500">{MODULE_HINTS[m.module]}</p>
            </div>
            <button
              role="switch"
              aria-checked={m.enabled}
              aria-label={m.label}
              disabled={!canManage || saving !== undefined}
              onClick={() => toggle(m.module)}
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-60 ${
                m.enabled ? "bg-indigo-600" : "bg-slate-200"
              }`}
            >
              <span
                className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition ${
                  m.enabled ? "left-5.5" : "left-0.5"
                }`}
              />
            </button>
          </li>
        ))}
      </ul>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}

function Badge({ tone, children }: { tone: "green" | "amber" | "indigo" | "slate"; children: string }) {
  const tones = {
    green: "bg-green-50 text-green-700 ring-green-600/20",
    amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
    indigo: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
    slate: "bg-slate-100 text-slate-600 ring-slate-500/20",
  };
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${tones[tone]}`}>{children}</span>;
}
