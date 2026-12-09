import { Suspense } from "react";
import { CustomerAccount } from "@/components/account-page";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/account">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Your account", { private: true });
}

async function Content({ params }: Props) {
  const { host } = await params;
  return <StoreShell hostParam={host}>{(store) => <CustomerAccount {...store} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
