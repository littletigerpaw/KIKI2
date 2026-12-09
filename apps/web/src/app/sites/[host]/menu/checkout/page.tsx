import { Suspense } from "react";
import { FoodCheckout } from "@/components/restaurant/food-checkout";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/menu/checkout">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Checkout", { private: true });
}

async function Content({ params }: Props) {
  const { host } = await params;
  return (
    <StoreShell hostParam={host}>
      {(store) =>
        store.business.takes_orders ? <FoodCheckout {...store} /> : <p className="py-24 text-center text-slate-500">This isn&apos;t available at {store.business.name} yet.</p>
      }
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
