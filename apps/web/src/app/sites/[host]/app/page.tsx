import { Suspense } from "react";
import { InstallApp } from "@/components/shop/store-app";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { appIconUrl } from "@/lib/store";

type Props = PageProps<"/sites/[host]/app">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Get our app");
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return <StoreShell hostParam={hostParam}>{({ business, base }) => <InstallApp name={business.name} icon={appIconUrl(business, base, 192)} playUrl={business.play_url} appStoreUrl={business.app_store_url} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
