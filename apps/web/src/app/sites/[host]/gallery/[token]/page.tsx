import { Suspense } from "react";
import { ClientGallery } from "@/components/galleries/galleries";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/gallery/[token]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Your photos", { private: true });
}

async function Content({ params }: Props) {
  const { host: hostParam, token } = await params;
  return <StoreShell hostParam={hostParam}>{({ host }) => <ClientGallery host={host} token={token} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
