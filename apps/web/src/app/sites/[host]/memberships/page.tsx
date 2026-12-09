import { Suspense } from "react";
import { JoinPlans } from "@/components/memberships/join-plans";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadMemberPlans } from "@/lib/store";

type Props = PageProps<"/sites/[host]/memberships">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Memberships", { path: "/memberships", description: "Memberships and their perks." });
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        if (!business.has_memberships) return <p className="py-24 text-center text-slate-500">No memberships here yet.</p>;
        const plans = (await loadMemberPlans(host)) ?? [];
        return (
          <div className="mx-auto max-w-5xl px-6 py-12">
            <h1 className="text-center text-3xl font-bold text-slate-900">Become a member</h1>
            <p className="mt-2 text-center text-slate-500">Join {business.name} and enjoy member perks. Cancel anytime.</p>
            <div className="mt-10">
              {plans.length === 0 ? <p className="py-16 text-center text-slate-500">Memberships are coming soon.</p> : <JoinPlans plans={plans} host={host} base={base} />}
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
