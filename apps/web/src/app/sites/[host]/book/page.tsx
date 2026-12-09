import { Suspense } from "react";
import { ServiceList } from "@/components/shop/service-list";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadServices } from "@/lib/store";

type Props = PageProps<"/sites/[host]/book">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Book", { path: "/book", description: "Book online in a minute." });
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        if (!business.takes_bookings) {
          return <p className="py-24 text-center text-slate-500">{business.name} doesn&apos;t take bookings online yet.</p>;
        }
        const services = (await loadServices(host)) ?? [];
        return (
          <div className="mx-auto max-w-4xl px-6 py-12">
            <h1 className="text-3xl font-bold text-slate-900">Book an appointment</h1>
            <p className="mt-2 text-slate-500">Choose a service to see available times.</p>
            <div className="mt-8">
              <ServiceList services={services} base={base} />
            </div>
          </div>
        );
      }}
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
