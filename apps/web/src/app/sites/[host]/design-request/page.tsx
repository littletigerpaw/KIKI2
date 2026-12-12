import { Suspense } from "react";
import { DesignRequestForm } from "@/components/design-requests/design-requests";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/design-request">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Request a design");
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return <StoreShell hostParam={hostParam}>{({ host, business }) => <DesignRequestForm host={host} storeName={business.name} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
