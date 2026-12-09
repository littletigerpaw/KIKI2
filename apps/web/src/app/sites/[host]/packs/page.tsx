import { Suspense } from "react";
import { PacksStore } from "@/components/packs/store-packs";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadPackPlans } from "@/lib/store";

type Props = PageProps<"/sites/[host]/packs">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Class packs", { path: "/packs", description: "Class packs: save when you buy several visits." });
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        const plans = business.has_packs ? await loadPackPlans(host) : null;
        if (!plans?.length) return <p className="py-24 text-center text-slate-500">Class packs aren&apos;t available here yet.</p>;
        return (
          <div className="mx-auto max-w-5xl px-6 py-12">
            <h1 className="text-center text-3xl font-bold text-slate-900">Class packs</h1>
            <p className="mt-2 mb-10 text-center text-slate-500">Buy classes ahead and save. Use one credit each time you book.</p>
            <PacksStore host={host} base={base} plans={plans} />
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
