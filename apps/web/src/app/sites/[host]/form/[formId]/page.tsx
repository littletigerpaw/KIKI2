import { Suspense } from "react";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { SignWaiver } from "@/components/waivers/sign-waiver";

type Props = PageProps<"/sites/[host]/form/[formId]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Sign a form", { private: true });
}

async function Content({ params }: Props) {
  const { host, formId } = await params;
  return <StoreShell hostParam={host}>{({ host: h }) => <SignWaiver host={h} formId={formId} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
