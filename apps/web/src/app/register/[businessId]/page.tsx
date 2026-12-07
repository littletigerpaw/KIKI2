"use client";

import dynamic from "next/dynamic";
import { use } from "react";
import { Loading } from "@/components/ui";

// Depends on who is signed in (in the browser), so it renders there.
const RegisterApp = dynamic(() => import("@/components/pos/register-app").then((m) => m.RegisterApp), { ssr: false, loading: () => <Loading /> });

export default function RegisterPage({ params }: PageProps<"/register/[businessId]">) {
  const { businessId } = use(params);
  return <RegisterApp businessId={businessId} />;
}
