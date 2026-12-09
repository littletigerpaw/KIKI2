import { Suspense } from "react";
import Link from "next/link";
import { Avatar } from "@/components/bookings/team-profiles";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { money } from "@/lib/money";
import { loadServices, loadTeam } from "@/lib/store";

type Props = PageProps<"/sites/[host]/team">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Our team", { path: "/team", description: "Meet our team." });
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        if (!business.takes_bookings) {
          return <p className="py-24 text-center text-slate-500">{business.name} doesn&apos;t take bookings online yet.</p>;
        }
        const [team, services] = await Promise.all([loadTeam(host), loadServices(host)]);
        const byId = new Map((services ?? []).map((s) => [s.id, s]));
        return (
          <div className="mx-auto max-w-5xl px-6 py-12">
            <h1 className="text-3xl font-bold text-slate-900">Our team</h1>
            <p className="mt-2 text-slate-500">Choose who you&apos;d like to see, then pick a time.</p>
            {!team || team.length === 0 ? (
              <p className="py-16 text-center text-slate-500">
                Meet our team soon.{" "}
                <Link href={`${base}/book`} className="font-semibold text-[var(--store)]">
                  Book an appointment
                </Link>
              </p>
            ) : (
              <ul className="mt-10 grid gap-6 md:grid-cols-2">
                {team.map((m) => {
                  const theirs = m.services.map((id) => byId.get(id)).filter((s) => s !== undefined);
                  return (
                    <li key={m.id} className="flex flex-col rounded-2xl p-6 ring-1 ring-slate-200">
                      <div className="flex items-center gap-4">
                        <Avatar src={m.photo_url} name={m.name} size="size-20" />
                        <div>
                          <h2 className="text-xl font-semibold text-slate-900">{m.name}</h2>
                          {m.title && <p className="text-sm text-slate-500">{m.title}</p>}
                        </div>
                      </div>
                      {m.specialties.length > 0 && (
                        <p className="mt-4 flex flex-wrap gap-1.5">
                          {m.specialties.map((s) => (
                            <span key={s} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                              {s}
                            </span>
                          ))}
                        </p>
                      )}
                      {m.bio && <p className="mt-4 text-sm leading-relaxed whitespace-pre-line text-slate-600">{m.bio}</p>}
                      {theirs.length > 0 && (
                        <div className="mt-auto pt-5">
                          <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Book with {m.name}</p>
                          <ul className="mt-2 space-y-2">
                            {theirs.map((s) => (
                              <li key={s.id}>
                                <Link
                                  href={`${base}/book/${s.id}?staff=${m.id}`}
                                  className="flex items-center justify-between rounded-lg px-3 py-2 text-sm ring-1 ring-slate-200 hover:ring-[var(--store)]"
                                >
                                  <span className="font-medium text-slate-800">{s.name}</span>
                                  <span className="text-slate-500">
                                    {s.price_cents ? money(s.price_cents) : "Free"} · <span className="font-semibold text-[var(--store)]">Book →</span>
                                  </span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      }}
    </StoreShell>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
