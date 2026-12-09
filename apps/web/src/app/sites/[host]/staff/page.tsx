import { Suspense } from "react";
import { StaffLogin } from "@/components/staff-page";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/staff">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Employee login", { private: true });
}

async function Content({ params }: Props) {
  const { host } = await params;
  return <StoreShell hostParam={host}>{({ business }) => <StaffLogin business={business} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
