import { Suspense } from "react";
import { CartView } from "@/components/shop/cart-view";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/cart">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Cart", { private: true });
}

async function Content({ params }: Props) {
  const { host } = await params;
  return <StoreShell hostParam={host}>{(store) => <CartView {...store} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
