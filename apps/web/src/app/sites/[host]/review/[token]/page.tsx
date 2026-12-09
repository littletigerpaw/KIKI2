import { Suspense } from "react";
import { LeaveReview } from "@/components/reviews/leave-review";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/review/[token]">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Leave a review", { private: true });
}

async function Content({ params }: Props) {
  const { host, token } = await params;
  return <StoreShell hostParam={host}>{({ host: h }) => <LeaveReview host={h} token={token} />}</StoreShell>;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
