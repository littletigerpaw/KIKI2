"use client";

import { useBusiness } from "@/components/business-context";
import { Campaigns } from "@/components/marketing/campaigns";
import { CartReminders } from "@/components/marketing/cart-reminders";
import { Feeds } from "@/components/marketing/feeds";
import { Newsletters } from "@/components/marketing/newsletters";
import { TrackingIds } from "@/components/marketing/tracking-ids";
import { Card, ErrorNote, Loading } from "@/components/ui";
import { useApi } from "@/lib/use-api";
import type { MarketingOverview } from "@/components/marketing/types";

export default function MarketingPage() {
  const { business } = useBusiness();
  const { data, error, setData } = useApi<MarketingOverview>(`/businesses/${business.id}/marketing`);

  if (business.role === "staff") return <ErrorNote>Only owners and admins can manage marketing.</ErrorNote>;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;

  return (
    <div className="space-y-6">
      <Newsletters businessId={business.id} />
      {business.modules.some((m) => m.module === "products" && m.enabled) && <CartReminders businessId={business.id} />}
      <Campaigns businessId={business.id} />
      {data.feed && <Feeds feed={data.feed} />}
      <TrackingIds businessId={business.id} tracking={data.tracking} onSaved={(tracking) => setData({ ...data, tracking })} />
      <Card title="Coming next: run Meta ads from KIKI" description="Create, pause and budget Instagram and Facebook ads here, with spend and results pulled in automatically.">
        <p className="text-sm text-slate-600">
          This needs KIKI&apos;s Meta app to be approved by Meta. Until then, create ads in Meta Ads Manager using your
          campaign links above. Results still show up here.
        </p>
      </Card>
    </div>
  );
}
