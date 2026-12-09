import { Suspense } from "react";
import { ReviewsSection } from "@/components/reviews/reviews-section";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/reviews">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Reviews", { path: "/reviews", description: "What our customers say." });
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {({ business, host }) => (
        <div className="mx-auto max-w-3xl px-6 py-12">
          <h1 className="mb-6 text-3xl font-bold text-slate-900">What customers say about {business.name}</h1>
          {business.has_reviews ? <ReviewsSection host={host} storeName={business.name} showSubject /> : null}
          <p className="mt-8 text-xs text-slate-400">Every review comes from a real customer after a purchase.</p>
        </div>
      )}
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
