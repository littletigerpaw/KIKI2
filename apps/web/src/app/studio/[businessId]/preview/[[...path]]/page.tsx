"use client";

import dynamic from "next/dynamic";
import { Suspense, use } from "react";
import { Loading } from "@/components/ui";

const StudioPreview = dynamic(() => import("@/components/studio/studio-preview").then((m) => m.StudioPreview), { ssr: false, loading: () => <Loading label="Loading your preview…" /> });

function Preview({ params }: { params: Promise<{ businessId: string; path?: string[] }> }) {
  const { businessId, path } = use(params);
  return <StudioPreview businessId={businessId} path={"/" + (path ?? []).join("/")} />;
}

export default function PreviewPage({ params }: PageProps<"/studio/[businessId]/preview/[[...path]]">) {
  return (
    <Suspense fallback={<Loading label="Loading your preview…" />}>
      <Preview params={params} />
    </Suspense>
  );
}
