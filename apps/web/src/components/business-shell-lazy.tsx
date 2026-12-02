"use client";

import dynamic from "next/dynamic";
import { Loading } from "@/components/ui";

// The business tabs depend on the signed-in user, which lives in the browser,
// so they render there only; the server sends the loading state.
export const BusinessShellLazy = dynamic(() => import("@/components/business-shell").then((m) => m.BusinessShell), {
  ssr: false,
  loading: () => <Loading />,
});
