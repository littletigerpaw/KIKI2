import { Suspense } from "react";
import { PromoterPage } from "@/components/events/guest-lists";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/promoter/[token]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Promoter list", { private: true });
}

async function Content({ params }: Props) {
  const { host: hostParam, token } = await params;
  return <StoreShell hostParam={hostParam}>{({ host }) => <PromoterPage host={host} token={token} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
