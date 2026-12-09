import { Suspense } from "react";
import { ClassSchedule } from "@/components/classes/class-schedule";
import { StoreShell, storeTitle } from "@/components/store-shell";

type Props = PageProps<"/sites/[host]/schedule">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Class schedule", { path: "/schedule", description: "This week’s classes: see times and spots left, and book online." });
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {({ business, host, base }) =>
        business.has_schedule ? (
          <div className="mx-auto max-w-3xl px-6 py-12">
            <h1 className="text-3xl font-bold text-slate-900">Class schedule</h1>
            <p className="mt-1 mb-8 text-slate-500">
              Book your spot ahead.{business.has_packs && " Got a class pack? Sign in and use a credit when you book."}
            </p>
            <ClassSchedule host={host} base={base} />
          </div>
        ) : (
          <p className="py-24 text-center text-slate-500">There&apos;s no class schedule here yet.</p>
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
