import { Suspense } from "react";
import { TrackPage } from "@/components/jobs/jobs";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/track/[token]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Track your job", { private: true });
}

async function Content({ params }: Props) {
  const { host: hostParam, token } = await params;
  return <StoreShell hostParam={hostParam}>{({ host }) => <TrackPage host={host} token={token} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
