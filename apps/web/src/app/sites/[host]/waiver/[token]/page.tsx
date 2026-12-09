import { Suspense } from "react";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { SignWaiver } from "@/components/waivers/sign-waiver";

type Props = PageProps<"/sites/[host]/waiver/[token]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Sign before you arrive", { private: true });
}

async function Content({ params }: Props) {
  const { host, token } = await params;
  return <StoreShell hostParam={host}>{({ host: h }) => <SignWaiver host={h} token={token} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
