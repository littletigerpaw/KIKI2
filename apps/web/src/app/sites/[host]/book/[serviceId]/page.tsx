import { Suspense } from "react";
import Link from "next/link";
import { BookingFlow } from "@/components/shop/booking-flow";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadServices } from "@/lib/store";

type Props = PageProps<"/sites/[host]/book/[serviceId]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Book");
}

async function Content({ params }: Props) {
  const { host: hostParam, serviceId } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        const service = (await loadServices(host))?.find((s) => s.id === serviceId);
        if (!business.takes_bookings || !service) {
          return (
            <div className="py-24 text-center">
              <p className="text-slate-500">This service isn&apos;t available to book.</p>
              <Link href={`${base}/book`} className="mt-4 inline-block font-semibold text-[var(--store)]">
                See all services
              </Link>
            </div>
          );
        }
        return <BookingFlow service={service} host={host} base={base} storeName={business.name} />;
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
