import { Suspense } from "react";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { Unsubscribe } from "@/components/shop/unsubscribe";

type Props = PageProps<"/sites/[host]/unsubscribe/[token]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Email preferences", { private: true });
}

async function Content({ params }: Props) {
  const { host: hostParam, token } = await params;
  return <StoreShell hostParam={hostParam}>{({ host, base }) => <Unsubscribe host={host} base={base} token={token} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
