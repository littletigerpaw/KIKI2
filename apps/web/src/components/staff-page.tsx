"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { signIn } from "@/lib/session";
import type { Me, PublicBusiness } from "@/lib/types";

// Employees of this store sign in here and go straight to its dashboard.
export function StaffLogin({ business }: { business: PublicBusiness }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const address = email.trim().toLowerCase();
    try {
      const me = await api<Me>("/me", { headers: { Authorization: `Bearer dev:${address}` } });
      if (!me.businesses.some((b) => b.id === business.id)) {
        setError(`This email isn't on the ${business.name} team. Ask the owner to add you under Team.`);
        setBusy(false);
        return;
      }
      signIn(address);
      router.push(`/dashboard/${business.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex justify-center px-6 py-20">
      <form onSubmit={submit} className="w-full max-w-sm rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Employees</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Sign in to {business.name}</h1>
        <p className="mt-1 text-sm text-slate-500">For the {business.name} team. Shopping here? Use Account instead.</p>
        <label className="mt-6 block text-sm font-medium text-slate-700" htmlFor="staff-email">
          Work email
        </label>
        <input
          id="staff-email"
          type="email"
          required
          autoFocus
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className={`mt-2 ${inputClass}`}
        />
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="mt-6 w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
        >
          {busy ? "One moment…" : "Sign in"}
        </button>
        <p className="mt-4 text-xs text-slate-400">Development sign-in: no password needed yet.</p>
      </form>
    </div>
  );
}
