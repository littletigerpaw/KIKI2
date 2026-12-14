import { Suspense } from "react";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { PostBody, postDate } from "@/components/posts/post-body";
import { StoreShell } from "@/components/store-shell";
import { storeMetadata } from "@/lib/seo";
import { loadBusiness, loadPost, toHost } from "@/lib/store";

type Props = PageProps<"/sites/[host]/news/[slug]">;

export async function generateMetadata({ params }: Props) {
  const { host, slug } = await params;
  const [business, post] = await Promise.all([loadBusiness(toHost(host)), loadPost(toHost(host), slug)]);
  if (!business || !post) return { title: { absolute: "Not found" }, robots: { index: false } };
  return storeMetadata(business, { page: post.title, path: `/news/${post.slug}`, description: post.excerpt || post.body.slice(0, 160), image: post.cover_image, type: "article" });
}

async function Content({ params }: Props) {
  const { host: hostParam, slug } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        const post = await loadPost(host, slug);
        if (!post) {
          return (
            <div className="py-24 text-center">
              <p className="text-slate-500">This post isn&apos;t available.</p>
              <Link href={`${base}/news`} className="mt-4 inline-block font-semibold text-[var(--store)]">See all news</Link>
            </div>
          );
        }
        return (
          <article className="mx-auto max-w-3xl px-6 py-10">
            <JsonLd data={{
              "@context": "https://schema.org", "@type": "BlogPosting", headline: post.title, description: post.excerpt || undefined,
              image: post.cover_image || undefined, datePublished: post.published_at || undefined,
              author: { "@type": post.author ? "Person" : "Organization", name: post.author || business.name },
              publisher: { "@type": "Organization", name: business.name },
            }} />
            <Link href={`${base}/news`} className="text-sm text-slate-500 hover:text-slate-800">← All news</Link>
            <p className="mt-6 text-sm font-semibold tracking-wide text-slate-500 uppercase">{postDate(post.published_at, business.timezone)}</p>
            <h1 className="mt-2 text-4xl font-bold tracking-tight text-slate-900">{post.title}</h1>
            {post.author && <p className="mt-3 text-slate-600">By {post.author}</p>}
            {post.cover_image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={post.cover_image} alt={post.cover_alt} className="mt-8 aspect-[16/9] w-full rounded-2xl object-cover" />
            )}
            {post.excerpt && <p className="mt-8 text-xl leading-relaxed text-slate-600">{post.excerpt}</p>}
            <div className="mt-8"><PostBody body={post.body} base={base} /></div>
            <div className="mt-12 border-t border-slate-200 pt-6">
              <Link href={`${base}/news`} className="font-semibold text-[var(--store)]">More from {business.name} →</Link>
            </div>
          </article>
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
