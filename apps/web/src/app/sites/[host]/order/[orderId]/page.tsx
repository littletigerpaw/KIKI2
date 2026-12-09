import { Suspense } from "react";
import { OrderStatus } from "@/components/restaurant/order-status";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/order/[orderId]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Your order", { private: true });
}

async function Content({ params, searchParams }: Props) {
  const { host, orderId } = await params;
  const { key } = await searchParams;
  return (
    <StoreShell hostParam={host}>
      {({ business, host: h, base }) =>
        typeof key === "string" ? (
          <OrderStatus host={h} base={base} orderId={orderId} accessKey={key} timeZone={business.timezone} />
        ) : (
          <p className="py-24 text-center text-slate-500">Open this page from the link in your order email.</p>
        )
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
