import { Suspense } from "react";
import Link from "next/link";
import { PostCard } from "@/components/posts/post-body";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadPosts } from "@/lib/store";

type Props = PageProps<"/sites/[host]/news">;
const PER_PAGE = 12;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "News", { path: "/news", description: "News, updates and stories." });
}

async function Content({ params, searchParams }: Props) {
  const { host: hostParam } = await params;
  const raw = (await searchParams).page;
  const page = Math.max(1, Math.min(Number(Array.isArray(raw) ? raw[0] : raw) || 1, 1000));
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        const data = await loadPosts(host, PER_PAGE, (page - 1) * PER_PAGE);
        const posts = data?.posts ?? [];
        return (
          <div className="mx-auto max-w-6xl px-6 py-12">
            <h1 className="text-3xl font-bold text-slate-900">News from {business.name}</h1>
            {posts.length === 0 ? (
              <p className="mt-8 rounded-2xl bg-slate-50 px-6 py-16 text-center text-slate-500">No news yet. Check back soon!</p>
            ) : (
              <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {posts.map((p) => <li key={p.slug}><PostCard post={p} base={base} timeZone={business.timezone} /></li>)}
              </ul>
            )}
            {(page > 1 || data?.more) && (
              <nav className="mt-10 flex justify-between text-sm font-semibold" aria-label="More news">
                {page > 1 ? <Link href={`${base}/news${page > 2 ? `?page=${page - 1}` : ""}`} className="text-[var(--store)]">← Newer</Link> : <span />}
                {data?.more && <Link href={`${base}/news?page=${page + 1}`} className="text-[var(--store)]">Older →</Link>}
              </nav>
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
