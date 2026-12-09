import { Suspense } from "react";
import { CustomerDoc } from "@/components/invoices/customer-doc";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/doc/[docId]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Your quote or invoice", { private: true });
}

async function Content({ params, searchParams }: Props) {
  const { host, docId } = await params;
  const { key } = await searchParams;
  return (
    <StoreShell hostParam={host}>
      {({ host: h }) =>
        typeof key === "string" ? <CustomerDoc host={h} docId={docId} accessKey={key} /> : <p className="py-24 text-center text-slate-500">Open this page from the link in your email.</p>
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
