import { Suspense } from "react";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { TicketPage } from "@/components/tours/ticket-page";

type Props = PageProps<"/sites/[host]/ticket/[orderId]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Your tickets", { private: true });
}

async function Content({ params, searchParams }: Props) {
  const { host, orderId } = await params;
  const { key } = await searchParams;
  return (
    <StoreShell hostParam={host}>
      {({ host: h, base }) =>
        typeof key === "string" ? (
          <TicketPage host={h} base={base} orderId={orderId} accessKey={key} />
        ) : (
          <p className="py-24 text-center text-slate-500">Open this page from the link in your booking email.</p>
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
