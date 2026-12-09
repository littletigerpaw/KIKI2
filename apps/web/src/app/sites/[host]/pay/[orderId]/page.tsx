import { Suspense } from "react";
import { PhonePay } from "@/components/pos/phone-pay";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/pay/[orderId]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Pay", { private: true });
}

async function Content({ params, searchParams }: Props) {
  const { host, orderId } = await params;
  const { key } = await searchParams;
  return (
    <StoreShell hostParam={host}>
      {({ host: h }) => typeof key === "string" ? <PhonePay host={h} orderId={orderId} accessKey={key} /> : <p className="py-24 text-center text-slate-500">Scan the code at the counter to pay.</p>}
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
