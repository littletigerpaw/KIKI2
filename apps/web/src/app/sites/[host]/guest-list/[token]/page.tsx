import { Suspense } from "react";
import { GuestSpot } from "@/components/events/guest-lists";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/guest-list/[token]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Guest list", { private: true });
}

async function Content({ params }: Props) {
  const { host: hostParam, token } = await params;
  return <StoreShell hostParam={hostParam}>{({ host, base }) => <GuestSpot host={host} base={base} token={token} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
