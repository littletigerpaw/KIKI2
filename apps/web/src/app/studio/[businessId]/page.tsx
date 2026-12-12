"use client";

import dynamic from "next/dynamic";
import { use } from "react";
import { Loading } from "@/components/ui";

// The editor runs in the browser (it saves as you go).
const StudioApp = dynamic(() => import("@/components/studio/studio-app").then((m) => m.StudioApp), { ssr: false, loading: () => <Loading label="Opening KIKI Studio…" /> });

export default function StudioPage({ params }: PageProps<"/studio/[businessId]">) {
  const { businessId } = use(params);
  return <StudioApp businessId={businessId} />;
}
