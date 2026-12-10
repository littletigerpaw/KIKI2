"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { getEmail, signIn } from "@/lib/session";
import type { Me } from "@/lib/types";

type Mode = "signin" | "signup";

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);

  // Already signed in? Go straight to the dashboard.
  useEffect(() => {
    if (getEmail()) router.replace("/dashboard");
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setNotFound(false);
    const address = email.trim().toLowerCase();
    // Dev sign-in: the API accepts "dev:<email>". Firebase replaces this later.
    const as = { headers: { Authorization: `Bearer dev:${address}` } };
    try {
      if (mode === "signup") {
        await api<Me>("/me", { ...as, method: "PATCH", body: JSON.stringify({ display_name: name }) });
        signIn(address);
        router.replace("/dashboard/new");
      } else {
        const me = await api<Me>("/me", as);
        if (!me.display_name && me.businesses.length === 0 && !me.kiki_admin) {
          setNotFound(true);
          setBusy(false);
          return;
        }
        signIn(address);
        router.replace(me.kiki_admin && me.businesses.length === 0 ? "/dashboard/admin" : "/dashboard");
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const signup = mode === "signup";
  const other = signup ? "/login" : "/signup";
  const withEmail = email ? `${other}?email=${encodeURIComponent(email)}` : other;

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <Link href="/" className="text-xl font-bold tracking-tight text-indigo-600">
          KIKI
        </Link>
        <div className="mt-6 grid grid-cols-2 rounded-lg bg-slate-200/70 p-1 text-sm font-semibold">
          <Link
            href={signup ? withEmail : "/login"}
            className={`rounded-md py-2 text-center ${!signup ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            Sign in
          </Link>
          <Link
            href={signup ? "/signup" : withEmail}
            className={`rounded-md py-2 text-center ${signup ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            Create account
          </Link>
        </div>

        <form onSubmit={submit} className="mt-4 rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
          <h1 className="text-2xl font-semibold text-slate-900">{signup ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {signup ? "Then you'll set up your business in a minute." : "Sign in to open your dashboard."}
          </p>

          {signup && (
            <>
              <label className="mt-6 block text-sm font-medium text-slate-700" htmlFor="name">
                Your name
              </label>
              <input
                id="name"
                required
                maxLength={120}
                autoFocus
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ana Lopez"
                className={`mt-2 ${inputClass}`}
              />
            </>
          )}

          <label className={`${signup ? "mt-4" : "mt-6"} block text-sm font-medium text-slate-700`} htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            autoFocus={!signup}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={`mt-2 ${inputClass}`}
          />

          {notFound && (
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
              There&apos;s no account for this email yet.{" "}
              <Link href={withEmail} className="font-semibold underline">
                Create one
              </Link>
            </p>
          )}
          <div className="mt-4">
            <ErrorNote>{error}</ErrorNote>
          </div>

          <Button type="submit" className="mt-6 w-full" disabled={busy}>
            {busy ? "One moment…" : signup ? "Create account" : "Sign in"}
          </Button>
          <p className="mt-4 text-xs text-slate-400">
            Development sign-in: no password needed. Real logins arrive when Firebase is connected.
          </p>
        </form>
      </div>
    </main>
  );
}
