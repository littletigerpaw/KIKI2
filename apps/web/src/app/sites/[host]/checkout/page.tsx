import { Suspense } from "react";
import { CheckoutView } from "@/components/shop/checkout-view";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/checkout">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Checkout");
}

async function Content({ params }: Props) {
  const { host } = await params;
  return <StoreShell hostParam={host}>{(store) => <CheckoutView {...store} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
