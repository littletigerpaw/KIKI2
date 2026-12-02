import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

// The bar above and below every page of a store: its name, the customer's account,
// and a quiet link for employees.
export function StoreFrame({
  name,
  color,
  base,
  children,
}: {
  name: string;
  color: string;
  base: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-white" style={{ "--store": color } as CSSProperties}>
      <header className="border-b border-slate-100">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <Link href={base || "/"} className="font-semibold text-slate-900">
            {name}
          </Link>
          <Link href={`${base}/account`} className="text-sm font-semibold text-[var(--store)] hover:opacity-80">
            Account
          </Link>
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="border-t border-slate-100">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5 text-xs text-slate-400">
          <span>
            © {name} · Made with <span className="font-semibold text-indigo-500">KIKI</span>
          </span>
          <Link href={`${base}/staff`} className="hover:text-slate-600">
            Employee login
          </Link>
        </div>
      </footer>
    </div>
  );
}

export function StoreNotFound({ host, message = "No site at this address" }: { host: string; message?: string }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-2xl font-semibold">{message}</h1>
      <p className="text-gray-500">{host}</p>
    </main>
  );
}
