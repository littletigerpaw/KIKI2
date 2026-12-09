import { Suspense } from "react";
import { MemberCard } from "@/components/memberships/member-card";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/member/[memberId]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Your membership", { private: true });
}

async function Content({ params, searchParams }: Props) {
  const { host, memberId } = await params;
  const { key } = await searchParams;
  return (
    <StoreShell hostParam={host}>
      {({ business, host: h, base }) =>
        typeof key === "string" ? (
          <MemberCard host={h} base={base} memberId={memberId} accessKey={key} storeName={business.name} />
        ) : (
          <p className="py-24 text-center text-slate-500">Open this page from the link in your membership email, or from your account.</p>
        )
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
