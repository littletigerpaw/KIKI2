import { Suspense } from "react";
import { BuyGiftCard, CheckBalance } from "@/components/gift-cards/buy-gift-card";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadGiftCardInfo } from "@/lib/store";

type Props = PageProps<"/sites/[host]/gift-cards">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Gift cards", { path: "/gift-cards", description: "Gift cards, sent by email in seconds." });
}

async function Content({ params, searchParams }: Props) {
  const { host: hostParam } = await params;
  const { code } = await searchParams;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host }) => {
        const info = business.has_gift_cards ? await loadGiftCardInfo(host) : null;
        if (!info) return <p className="py-24 text-center text-slate-500">Gift cards aren&apos;t available here yet.</p>;
        return (
          <div className="mx-auto max-w-5xl space-y-16 px-6 py-12">
            <div>
              <h1 className="text-center text-3xl font-bold text-slate-900">Give a {business.name} gift card</h1>
              <p className="mt-2 mb-10 text-center text-slate-500">Delivered by email in seconds. The perfect gift.</p>
              <BuyGiftCard host={host} storeName={business.name} presets={info.presets} min={info.min_cents} max={info.max_cents} />
            </div>
            <CheckBalance host={host} initialCode={typeof code === "string" ? code : undefined} />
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
