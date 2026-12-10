"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

/** Shown when a page crashes: the error is reported to the KIKI admin and the person can try again. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportError(error), [error]);
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="text-4xl" aria-hidden>😕</p>
      <h1 className="mt-4 text-xl font-semibold text-slate-900">Something went wrong on this page</h1>
      <p className="mt-2 text-sm text-slate-500">We&apos;ve been told about it. Try again, or come back in a moment.</p>
      <button onClick={reset} className="mt-6 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">Try again</button>
    </div>
  );
}
