import { Suspense } from "react";
import { ReserveFlow } from "@/components/restaurant/reserve-flow";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/reserve">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Reserve a table", { path: "/reserve", description: "Reserve a table online." });
}

async function Content({ params }: Props) {
  const { host } = await params;
  return (
    <StoreShell hostParam={host}>
      {(store) =>
        store.business.takes_reservations ? <ReserveFlow {...store} /> : <p className="py-24 text-center text-slate-500">This isn&apos;t available at {store.business.name} yet.</p>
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
