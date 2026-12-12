"use client";

import dynamic from "next/dynamic";
import { Suspense, use } from "react";
import { Loading } from "@/components/ui";

// The editor runs in the browser (it saves as you go).
const StudioApp = dynamic(() => import("@/components/studio/studio-app").then((m) => m.StudioApp), { ssr: false, loading: () => <Loading label="Opening KIKI Studio…" /> });

function Studio({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = use(params);
  return <StudioApp businessId={businessId} />;
}

export default function StudioPage({ params }: PageProps<"/studio/[businessId]">) {
  return (
    <Suspense fallback={<Loading label="Opening KIKI Studio…" />}>
      <Studio params={params} />
    </Suspense>
  );
}
