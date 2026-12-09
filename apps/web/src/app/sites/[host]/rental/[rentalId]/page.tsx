import { Suspense } from "react";
import { RentalPage } from "@/components/rentals/rental-page";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/rental/[rentalId]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Your rental", { private: true });
}

async function Content({ params, searchParams }: Props) {
  const { host, rentalId } = await params;
  const { key } = await searchParams;
  return (
    <StoreShell hostParam={host}>
      {({ host: h }) => typeof key === "string" ? <RentalPage host={h} rentalId={rentalId} accessKey={key} /> : <p className="py-24 text-center text-slate-500">Open this page from the link in your email.</p>}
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
