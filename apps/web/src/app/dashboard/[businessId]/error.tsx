"use client";

import Link from "next/link";
import { ErrorNote } from "@/components/ui";

// Shown when a business can't be loaded (for example, you're not on its team).
export default function BusinessError({ error }: { error: Error }) {
  return (
    <div className="space-y-4">
      <ErrorNote>{error.message}</ErrorNote>
      <Link href="/dashboard" className="text-sm font-semibold text-indigo-600">
        ← Your businesses
      </Link>
    </div>
  );
}
