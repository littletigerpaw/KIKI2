import { Suspense } from "react";
import { VenueHireForm } from "@/components/events/venue-hire";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/private-events">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Private events");
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return <StoreShell hostParam={hostParam}>{({ host, base }) => <VenueHireForm host={host} base={base} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
