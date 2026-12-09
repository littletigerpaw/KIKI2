import { Suspense } from "react";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { WaitlistPage } from "@/components/waitlist/waitlist-page";

type Props = PageProps<"/sites/[host]/waitlist/[token]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Waitlist", { private: true });
}

async function Content({ params }: Props) {
  const { host: hostParam, token } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {({ business, host, base }) => (
        <WaitlistPage host={host} base={base} token={token} packsOn={business.has_packs}
          taxPercent={business.tax_on.includes("tickets") ? business.tax_rate : 0} />
      )}
    </StoreShell>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
