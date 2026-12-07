"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useBusiness } from "@/components/business-context";
import { Loading } from "@/components/ui";

// The counter moved to KIKI Register (full screen).
export default function PosPage() {
  const { business } = useBusiness();
  const router = useRouter();
  useEffect(() => router.replace(`/register/${business.id}`), [business.id, router]);
  return <Loading />;
}
