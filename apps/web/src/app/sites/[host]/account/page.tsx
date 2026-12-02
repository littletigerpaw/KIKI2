import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { CustomerAccount } from "@/components/account-page";
import { StoreFrame, StoreNotFound } from "@/components/store-frame";
import { loadBusiness, storeBase, toHost } from "@/lib/store";

type Props = PageProps<"/sites/[host]/account">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const business = await loadBusiness(toHost((await params).host));
  return { title: { absolute: business ? `Your account · ${business.name}` : "Site not found" } };
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  const host = toHost(hostParam);
  const [business, requestHeaders] = await Promise.all([loadBusiness(host), headers()]);
  if (!business) return <StoreNotFound host={host} />;
  const base = storeBase(requestHeaders.get("host"), hostParam);
  return (
    <StoreFrame name={business.name} color={business.primary_color} base={base}>
      <CustomerAccount business={business} />
    </StoreFrame>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
