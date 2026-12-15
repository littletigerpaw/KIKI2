"use client";

import { useActionState } from "react";
import { unlockPage, type UnlockState } from "@/app/sites/[host]/[[...path]]/unlock";

/** A password-protected page's screen: its name, the owner's hint, and the password box. */
export function LockScreen({ host, pageId, back, name, hint }: { host: string; pageId: string; back: string; name: string; hint?: string }) {
  const [state, action, pending] = useActionState<UnlockState, FormData>(unlockPage.bind(null, { host, pageId, back }), {});
  return (
    <main className="flex min-h-[70vh] items-center justify-center px-6 py-24">
      <form action={action} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div aria-hidden className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-2xl">🔒</div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{name}</h1>
        <p className="mt-2 text-sm text-slate-600">{hint || "This page is private. Enter the password to see it."}</p>
        <label className="mt-6 block text-left text-sm font-medium text-slate-700" htmlFor="page-password">Password</label>
        <input id="page-password" name="password" type="password" required autoFocus autoComplete="current-password" maxLength={100}
          aria-invalid={!!state.error} aria-describedby={state.error ? "page-password-error" : undefined}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-slate-500" />
        {state.error && <p id="page-password-error" role="alert" className="mt-2 text-left text-sm text-red-600">{state.error}</p>}
        <button type="submit" disabled={pending} className="mt-5 w-full rounded-lg bg-slate-900 px-4 py-2.5 font-semibold text-white hover:bg-slate-700 disabled:opacity-60">
          {pending ? "Checking…" : "Open the page"}
        </button>
      </form>
    </main>
  );
}
