import Link from "next/link";
import { BUILT_FOR, INDUSTRY_ICONS } from "@/lib/industries";

const features = [
  ["Your own website", "Design it without code in KIKI Studio and publish in one click."],
  ["Your own address", "Start at yourname.kiki and connect your own domain any time."],
  ["Tools for your industry", "Products, bookings, menus, listings, memberships and events."],
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-6">
      <header className="flex items-center justify-between py-6">
        <span className="text-xl font-bold tracking-tight text-indigo-600">KIKI</span>
        <nav className="flex items-center gap-4 text-sm font-semibold">
          <Link href="/login" className="text-slate-700 hover:text-slate-900">
            Sign in
          </Link>
          <Link href="/signup" className="rounded-lg bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-500">
            Create account
          </Link>
        </nav>
      </header>
      <section className="flex flex-1 flex-col items-center justify-center py-20 text-center">
        <h1 className="max-w-2xl text-5xl font-bold tracking-tight text-slate-900">
          Everything your business needs online, in one place
        </h1>
        <p className="mt-6 max-w-xl text-lg text-slate-600">
          Shops, salons, studios, venues, trades and more: get a website, a domain, an app and the
          tools for your industry, set up with sample content to start from.
        </p>
        <div className="mt-10 flex gap-3">
          <Link
            href="/signup"
            className="rounded-lg bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            Create your account
          </Link>
          <Link
            href="/login"
            className="rounded-lg bg-white px-6 py-3 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
          >
            Sign in
          </Link>
        </div>
        <div className="mt-16 w-full">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Built for</p>
          <ul className="mx-auto mt-4 flex max-w-4xl flex-wrap justify-center gap-2">
            {BUILT_FOR.map(([key, label]) => (
              <li key={key} className="rounded-full bg-white px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-200">
                {INDUSTRY_ICONS[key]} {label}
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-16 grid w-full gap-6 text-left sm:grid-cols-3">
          {features.map(([title, text]) => (
            <div key={title} className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <h2 className="font-semibold text-slate-900">{title}</h2>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
